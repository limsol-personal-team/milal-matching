from rest_framework import viewsets, status
from rest_framework.throttling import AnonRateThrottle
from rest_framework.decorators import action
from rest_framework.response import Response
from authz.permissions import HasAdminPermission
from users.serializers import EmailAccountSerializer
from users.models import Volunteer, MilalFriend, EmailAccount
from users.serializers import VolunteerSerializer, MilalFriendSerializer, VolunteerListSerializer, MilalFriendListSerializer
from records.models import VolunteerHours, MilalMatching
from django.utils import timezone
from datetime import timedelta
from datetime import datetime
from django.db import transaction
from django.db.models import Count, Max, Prefetch, Sum


class VolunteerViewSet(viewsets.ModelViewSet):
    """
    API endpoint that allows volunteers to be viewed or edited.
    """

    permission_classes = [HasAdminPermission]

    queryset = Volunteer.objects.all().order_by("first_name")
    serializer_class = VolunteerSerializer
    filterset_fields = {
        "id": ["exact"],
        "first_name": ["icontains"],
        "last_name": ["icontains"],
        "active": ["exact"],
    }

    @action(detail=False, methods=['post'])
    def update_active_state(self, request):
        """
        Update the active state of all volunteers based on:
        1. If volunteer was created within the cutoff date, OR
        2. If volunteer has volunteer hours with service_date within the cutoff date
        
        Optional parameters:
        - cutoff_date: ISO format date string (e.g., "2024-01-01"). 
          If not provided, defaults to 1 year ago from now.
        """
        # Get cutoff date from request or default to 1 year ago
        cutoff_date_str = request.data.get('cutoff_date')
        
        if cutoff_date_str:
            try:
                # Parse as naive datetime (assumed to be in local time)
                cutoff_date = datetime.fromisoformat(cutoff_date_str)
                # Make it timezone-aware in the server's local timezone
                cutoff_date = timezone.make_aware(cutoff_date)
            except ValueError:
                return Response({
                    'error': 'Invalid cutoff_date format. Use ISO format (e.g., "2024-01-01")'
                }, status=status.HTTP_400_BAD_REQUEST)
        else:
            # Default to 1 year ago from now
            cutoff_date = timezone.now() - timedelta(days=365)
        
        # Get all volunteers
        volunteers = Volunteer.objects.all()
        updated_count = 0
        
        for volunteer in volunteers:
            # Check if volunteer was created within the cutoff date
            created_within_cutoff = volunteer.created_at >= cutoff_date
            
            # Check if volunteer has hours within the cutoff date
            has_recent_hours = VolunteerHours.objects.filter(
                volunteer=volunteer,
                service_date__gte=cutoff_date
            ).exists()
            
            # Determine if volunteer should be active
            should_be_active = created_within_cutoff or has_recent_hours
            
            # Update if the active state needs to change
            if volunteer.active != should_be_active:
                volunteer.active = should_be_active
                volunteer.save()
                updated_count += 1
        
        return Response({
            'success': True,
            'message': f'Updated active state for {updated_count} volunteer(s)',
            'updated_count': updated_count,
            'total_volunteers': volunteers.count(),
            'cutoff_date': cutoff_date.strftime('%Y-%m-%d')
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'])
    def list_lightweight(self, request):
        """
        Return a lightweight list of volunteers with only ID and name.
        Useful for populating dropdowns and lists without loading full volunteer data.
        
        Query parameters:
        - include_day_matched: boolean (default: false) - whether to include is_day_matched field
        """
        from django.utils import timezone
        
        include_day_matched = request.query_params.get('include_day_matched', 'false').lower() == 'true'
        checked_in_today = request.query_params.get('checked_in_today', 'false').lower() == 'true'

        queryset = self.filter_queryset(self.get_queryset())

        if checked_in_today:
            local_date = timezone.localtime(timezone.now()).date()
            checked_in_ids = VolunteerHours.objects.filter(
                service_type=VolunteerHours.SATURDAY_AGAPE[0],
                service_date__date=local_date,
                volunteer__isnull=False,
            ).values_list('volunteer', flat=True)
            queryset = queryset.filter(id__in=checked_in_ids)

        if include_day_matched:
            # Prefetch today's matches to avoid N+1 queries
            local_date = timezone.localtime(timezone.now()).date()
            queryset = queryset.prefetch_related(
                Prefetch(
                    'milalmatching_set',
                    queryset=MilalMatching.objects.filter(match_date=local_date),
                    to_attr='today_matches'
                )
            )

        serializer = VolunteerListSerializer(queryset, many=True, context={'include_day_matched': include_day_matched})
        return Response(serializer.data)


class MilalFriendViewSet(viewsets.ModelViewSet):
    """
    API endpoint that allows milal friends to be viewed or edited.
    """

    permission_classes = [HasAdminPermission]

    queryset = MilalFriend.objects.all().order_by("first_name")
    serializer_class = MilalFriendSerializer
    filterset_fields = {
        "id": ["exact"],
        "first_name": ["icontains"],
        "last_name": ["icontains"],
        "active": ["exact"],
    }

    @action(detail=False, methods=['get'])
    def list_lightweight(self, request):
        """
        Return a lightweight list of Milal friends with only ID and name.
        Useful for populating dropdowns and lists without loading full Milal friend data.
        
        Query parameters:
        - include_day_matched: boolean (default: false) - whether to include is_day_matched field
        """
        from django.utils import timezone
        
        include_day_matched = request.query_params.get('include_day_matched', 'false').lower() == 'true'
        
        queryset = self.filter_queryset(self.get_queryset())
        
        if include_day_matched:
            # Prefetch today's matches to avoid N+1 queries
            local_date = timezone.localtime(timezone.now()).date()
            queryset = queryset.prefetch_related(
                Prefetch(
                    'milalmatching_set',
                    queryset=MilalMatching.objects.filter(match_date=local_date),
                    to_attr='today_matches'
                )
            )
        
        serializer = MilalFriendListSerializer(queryset, many=True, context={'include_day_matched': include_day_matched})
        return Response(serializer.data)


class EmailAccountViewSet(viewsets.ModelViewSet):
    """
    API endpoint that allows email accounts to be viewed or edited.
    """

    permission_classes = [HasAdminPermission]

    # Check-in stats let staff see what linking, delinking, or deleting an email will affect
    queryset = (
        EmailAccount.objects.annotate(
            checkin_count=Count("volunteerhours"),
            total_hours=Sum("volunteerhours__hours"),
            last_checkin=Max("volunteerhours__service_date"),
        )
        .select_related("user")
        .order_by("-created_at")
    )
    serializer_class = EmailAccountSerializer
    filterset_fields = {
        "user": ["exact", "isnull"],
        "email": ["exact", "iexact"],
        "display_name": ["icontains"],
        "group_added_at": ["isnull"],
    }

    @action(detail=False, methods=["post"])
    def mark_group_added(self, request):
        """
        Mark emails as added to the Milal Google Group (done by hand in Google Groups).
        Body: {"ids": [...]} — only the emails the staff member actually copied, so ones linked meanwhile stay pending.
        """
        ids = request.data.get("ids")
        if not ids or not isinstance(ids, list):
            return Response({"error": "ids (list) is required"}, status=status.HTTP_400_BAD_REQUEST)
        updated = EmailAccount.objects.filter(
            id__in=ids, user__isnull=False, group_added_at__isnull=True
        ).update(group_added_at=timezone.now())
        return Response({"updated": updated}, status=status.HTTP_200_OK)

    def destroy(self, request, *args, **kwargs):
        """
        Only unlinked emails can be deleted. Their hours have no volunteer, so they are deleted too
        rather than left with neither a volunteer nor an email. Hours credited to a volunteer are kept.
        """
        email_account = self.get_object()
        if email_account.user_id:
            return Response(
                {"error": "Delink this email from its volunteer before deleting it"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            deleted_hours, _ = VolunteerHours.objects.filter(
                email=email_account, volunteer__isnull=True
            ).delete()
            email_account.delete()

        return Response({"deleted_hours": deleted_hours}, status=status.HTTP_200_OK)


# from rest_framework.views import APIView

# class SimpleThrottledView(APIView):
#     throttle_classes = [AnonRateThrottle]

#     def get(self, request):
#         return Response({'message': 'Request is throttled if you exceed the limit'})