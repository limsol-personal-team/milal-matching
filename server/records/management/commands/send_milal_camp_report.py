import datetime
import os
from pathlib import Path

from django.conf import settings
from django.core.mail import EmailMessage
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from records.models import VolunteerHours
from records.utils import (
    check_libreoffice, generate_hours_logs_file, generate_volunteer_pdf_report, DOCX_SUPPORT
)
from users.models import EmailAccount


class Command(BaseCommand):
    help = (
        'Send Milal Camp volunteer hours reports by email. Ensures each volunteer has a '
        'VolunteerHours record for the camp (creating one if missing), then generates and '
        'emails a PDF report scoped to just the camp hours.'
    )

    def add_arguments(self, parser):
        parser.add_argument('--emails', nargs='+', required=True,
                             help='Email addresses of volunteers to report on (must already exist in the system)')
        parser.add_argument('--start_date', type=str, required=True,
                             help='Camp start date (YYYY-MM-DD)')
        parser.add_argument('--end_date', type=str, required=True,
                             help='Camp end date (YYYY-MM-DD)')
        parser.add_argument('--hours', type=float, required=True,
                             help='Number of hours to attribute for the camp')
        parser.add_argument('--attach_hours_logs', action='store_true',
                             help='Also attach a detailed text log of the camp hours entries')
        parser.add_argument('--dry-run', action='store_true',
                             help='Validate and report what would happen without creating records or sending email')

    def handle(self, *args, **options):
        emails = options['emails']
        hours = options['hours']
        attach_hours_logs = options['attach_hours_logs']
        dry_run = options['dry_run']

        try:
            start_date = datetime.datetime.strptime(options['start_date'], '%Y-%m-%d').date()
        except ValueError:
            raise CommandError('Invalid start_date format. Please use YYYY-MM-DD')

        try:
            end_date = datetime.datetime.strptime(options['end_date'], '%Y-%m-%d').date()
        except ValueError:
            raise CommandError('Invalid end_date format. Please use YYYY-MM-DD')

        if end_date < start_date:
            raise CommandError('end_date cannot be before start_date')

        if hours <= 0:
            raise CommandError('hours must be a positive number')

        camp_name = f'Milal Camp {start_date.year}'
        start_date_str = start_date.strftime('%Y-%m-%d')
        end_date_str = end_date.strftime('%Y-%m-%d')
        volunteer_period = f'{start_date_str} to {end_date_str}'

        if not dry_run and not DOCX_SUPPORT:
            raise CommandError('PDF generation requires python-docx. Install it with "pip install python-docx"')
        if not dry_run and not check_libreoffice():
            raise CommandError('PDF generation requires LibreOffice to be installed')

        sent, skipped = [], []

        for raw_email in emails:
            email_input = raw_email.strip()
            email_account = EmailAccount.objects.filter(email__iexact=email_input).select_related('user').first()

            if not email_account or not email_account.user:
                self.stdout.write(self.style.ERROR(
                    f'{email_input}: no volunteer found in the system for this email'
                ))
                skipped.append(email_input)
                continue

            volunteer = email_account.user
            volunteer_name = f'{volunteer.first_name} {volunteer.last_name}'

            # Cross-reference: confirm the volunteer was attributed these camp hours; create if missing
            existing = VolunteerHours.objects.filter(
                volunteer=volunteer,
                service_type=VolunteerHours.OTHER[0],
                service_date__date=start_date,
                hours=hours,
                description=camp_name,
            ).first()

            if existing:
                self.stdout.write(f'{volunteer_name} <{email_input}>: hours already attributed ({existing.id})')
            else:
                self.stdout.write(self.style.WARNING(
                    f'{volunteer_name} <{email_input}>: no matching hours found, will create '
                    f'{hours} hrs / other / {start_date_str} / "{camp_name}"'
                ))
                if not dry_run:
                    existing = VolunteerHours.objects.create(
                        volunteer=volunteer,
                        email=email_account,
                        service_type=VolunteerHours.OTHER[0],
                        service_date=timezone.make_aware(datetime.datetime.combine(start_date, datetime.time.min)),
                        hours=hours,
                        description=camp_name,
                    )
                    self.stdout.write(self.style.SUCCESS(f'  created VolunteerHours {existing.id}'))

            if dry_run:
                self.stdout.write(f'  [dry-run] would send report to all linked emails for {volunteer_name}')
                continue

            # Scope the report to just this camp's hours, not the volunteer's full history
            hours_entries = VolunteerHours.objects.filter(
                volunteer=volunteer,
                service_type=VolunteerHours.OTHER[0],
                description=camp_name,
                service_date__date__gte=start_date,
                service_date__date__lte=end_date,
            ).order_by('service_date')

            if not hours_entries.exists():
                self.stdout.write(self.style.ERROR(f'{volunteer_name}: no camp hours found even after cross-check, skipping'))
                skipped.append(email_input)
                continue

            linked_emails = EmailAccount.objects.filter(user=volunteer)

            pdf_path = None
            text_logs_path = None
            try:
                pdf_path, _, _ = generate_volunteer_pdf_report(
                    volunteer,
                    hours_entries,
                    period_override=volunteer_period,
                )

                if attach_hours_logs:
                    text_logs_path = generate_hours_logs_file(volunteer, hours_entries, start_date_str, end_date_str)

                self._send_camp_report_email(volunteer, linked_emails, pdf_path, volunteer_period, camp_name, text_logs_path)

                self.stdout.write(self.style.SUCCESS(
                    f'{volunteer_name}: report sent to {", ".join(e.email for e in linked_emails)}'
                ))
                sent.append(email_input)
            except Exception as e:
                self.stdout.write(self.style.ERROR(f'{volunteer_name}: failed to send report: {e}'))
                skipped.append(email_input)
            finally:
                if pdf_path and os.path.exists(pdf_path):
                    os.remove(pdf_path)
                if text_logs_path and os.path.exists(text_logs_path):
                    os.remove(text_logs_path)

        self.stdout.write('--------------------------------')
        if dry_run:
            self.stdout.write(self.style.SUCCESS('Dry run complete. No records created and no emails sent.'))
        else:
            self.stdout.write(self.style.SUCCESS(f'Sent: {len(sent)}  Skipped: {len(skipped)}'))
            if skipped:
                self.stdout.write(self.style.WARNING(f'Skipped emails: {", ".join(skipped)}'))

    def _send_camp_report_email(self, volunteer, linked_emails, pdf_path, volunteer_period, camp_name, text_logs_path):
        volunteer_name = f'{volunteer.first_name} {volunteer.last_name}'
        current_date = datetime.datetime.now().strftime('%Y-%m-%d')

        subject = f'{camp_name} Volunteer Hours Report - {volunteer_name} - {current_date}'

        if volunteer.bonus_percentage and volunteer.bonus_percentage > 0:
            template_filename = 'milal_camp_email_with_bonus_template.txt'
        else:
            template_filename = 'milal_camp_email_template.txt'

        template_path = Path(__file__).resolve().parent.parent.parent / 'templates' / template_filename
        try:
            with open(template_path, 'r', encoding='utf-8') as f:
                template_content = f.read()
        except FileNotFoundError:
            raise Exception('Email template file not found')

        body = template_content.format(
            volunteer_name=volunteer_name,
            report_date=current_date,
            volunteer_period=volunteer_period,
            camp_name=camp_name,
        ).strip()

        email = EmailMessage(
            subject=subject,
            body=body,
            from_email=settings.DEFAULT_FROM_EMAIL,
            to=[email_account.email for email_account in linked_emails],
            cc=[settings.DEFAULT_FROM_EMAIL],
        )

        with open(pdf_path, 'rb') as pdf_file:
            email.attach(
                f'{camp_name.replace(" ", "_")}_report_{volunteer_name.replace(" ", "_")}_{current_date}.pdf',
                pdf_file.read(),
                'application/pdf',
            )

        if text_logs_path:
            with open(text_logs_path, 'rb') as text_logs_file:
                email.attach(
                    f'{camp_name.replace(" ", "_")}_logs_{volunteer_name.replace(" ", "_")}_{current_date}.txt',
                    text_logs_file.read(),
                    'text/plain',
                )

        email.send()
