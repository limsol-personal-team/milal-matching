import datetime
import os
import random
import uuid

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from records.models import MilalMatching, VolunteerHours
from users.models import EmailAccount, MilalFriend, Volunteer

# Stable namespace so re-running the seed updates the same rows instead of duplicating them
SEED_NAMESPACE = uuid.UUID("6f1c2d3e-4b5a-4c6d-8e7f-90a1b2c3d4e5")

# (first, last, graduation_year, active, bonus_percentage, extra_emails)
VOLUNTEERS = [
    ("Grace", "Kim", 2025, True, None, 0),
    ("Daniel", "Park", 2026, True, 10, 1),
    ("Hannah", "Lee", 2025, True, None, 0),
    ("Joshua", "Choi", 2027, True, None, 0),
    ("Esther", "Jung", 2026, True, 20, 0),
    ("Samuel", "Kang", 2024, True, None, 1),
    ("Rachel", "Cho", 2027, True, None, 0),
    ("David", "Yoon", 2025, True, None, 0),
    ("Sarah", "Han", 2026, True, None, 0),
    ("Caleb", "Lim", 2028, True, None, 0),
    ("Leah", "Shin", 2023, False, None, 0),
    ("Noah", "Oh", 2022, False, None, 0),
]

# (first, last, active)
MILAL_FRIENDS = [
    ("Andrew", "Song", True),
    ("Michelle", "Kwon", True),
    ("Peter", "Hwang", True),
    ("Joy", "Ahn", True),
    ("Timothy", "Seo", True),
    ("Lydia", "Moon", True),
    ("James", "Baek", True),
    ("Ruth", "Nam", False),
]

# Check-in emails not yet linked to a volunteer (exercise the Link/Delink tab)
UNLINKED_EMAILS = [
    ("newvolunteer1@example.com", "Chris Ryu"),
    ("newvolunteer2@example.com", "Abby Jang"),
    ("visitor@example.com", "Visiting Parent"),
]

SATURDAYS_BACK = 12

# --crowd: extra name-only people from these combinations, to see how long lists behave
CROWD_FIRST = [
    "Aaron", "Bella", "Brian", "Chloe", "Daniel", "Elijah", "Emily", "Ethan", "Faith", "Gabriel", "Isaac", "Jenny",
    "Jonah", "Julia", "Kevin", "Lauren", "Lucas", "Megan", "Nathan", "Olivia", "Paul", "Rebecca", "Ryan", "Sophia",
]
CROWD_LAST = [
    "Ahn", "Bae", "Chang", "Chung", "Ha", "Heo", "Hong", "Hwang", "Jang", "Jeon", "Ko", "Kwak", "Lee", "Min", "Noh",
    "Pyo", "Ryu", "Seong", "Son", "Woo", "Yang", "Yu",
]


def seed_id(*parts):
    return uuid.uuid5(SEED_NAMESPACE, ":".join(str(p) for p in parts))


def recent_saturdays(today, count):
    """Past Saturdays only, so today's matching board starts empty (use --today for check-ins)"""
    last_saturday = today - datetime.timedelta(days=(today.weekday() - 5) % 7 or 7)
    return [last_saturday - datetime.timedelta(weeks=i) for i in range(count)]


class Command(BaseCommand):
    help = (
        "Seed the LOCAL dev database with sample volunteers, Milal friends, email accounts, "
        "volunteer hours, and match history. Idempotent. Refuses to run against prod."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--flush",
            action="store_true",
            help="Delete ALL volunteers, friends, emails, hours, and matches before seeding",
        )
        parser.add_argument(
            "--today",
            action="store_true",
            help="Also create check-ins for today (for 'checked in today' filters on the Matching page)",
        )
        parser.add_argument(
            "--crowd",
            type=int,
            default=0,
            metavar="N",
            help="Also add N name-only volunteers and N/3 Milal friends (about 1 in 6 inactive) to test long lists",
        )

    def handle(self, *args, **options):
        self._guard_against_prod()

        with transaction.atomic():
            if options["flush"]:
                for model in (MilalMatching, VolunteerHours, EmailAccount, MilalFriend, Volunteer):
                    deleted, _ = model.objects.all().delete()
                    self.stdout.write(f"Flushed {deleted} {model.__name__} rows")

            rng = random.Random(42)
            volunteers = self._seed_volunteers()
            friends = self._seed_friends()
            emails = self._seed_emails(volunteers)
            hours_count = self._seed_hours(rng, volunteers, emails, options["today"])
            match_count = self._seed_matches(rng, volunteers, friends)
            crowd = self._seed_crowd(options["crowd"])

        self.stdout.write(self.style.SUCCESS(
            f"Seeded {len(volunteers)} volunteers, {len(friends)} Milal friends, "
            f"{EmailAccount.objects.count()} email accounts, {hours_count} hours records, "
            f"{match_count} matches."
            + (f" Plus {crowd[0]} crowd volunteers and {crowd[1]} crowd friends." if options["crowd"] else "")
        ))

    def _guard_against_prod(self):
        engine = settings.DATABASES["default"]["ENGINE"]
        prod_env = os.getenv("PROD_ENV", "false").strip().lower() == "true"
        if prod_env or "sqlite" not in engine:
            raise CommandError(
                f"Refusing to seed: PROD_ENV={os.getenv('PROD_ENV')} engine={engine}. "
                "This command only runs against the local SQLite DB."
            )

    def _seed_crowd(self, count):
        """Name-only people (no hours, emails, or matches). Same names and IDs every run"""
        names = [(first, last) for last in CROWD_LAST for first in CROWD_FIRST]
        names = random.Random(7).sample(names, min(count, len(names)))
        for i, (first, last) in enumerate(names):
            Volunteer.objects.update_or_create(
                id=seed_id("crowd-volunteer", first, last),
                defaults={
                    "first_name": first,
                    "last_name": last,
                    "graduation_year": 2022 + i % 7,
                    "active": i % 6 != 0,
                    "description": "Seed data (crowd)",
                },
            )
        friend_names = names[: count // 3]
        for i, (first, last) in enumerate(friend_names):
            MilalFriend.objects.update_or_create(
                id=seed_id("crowd-friend", first, last),
                defaults={
                    "first_name": first,
                    "last_name": last,
                    "active": i % 6 != 0,
                    "description": "Seed data (crowd)",
                },
            )
        return len(names), len(friend_names)

    def _seed_volunteers(self):
        volunteers = []
        for first, last, grad, active, bonus, _ in VOLUNTEERS:
            volunteer, _ = Volunteer.objects.update_or_create(
                id=seed_id("volunteer", first, last),
                defaults={
                    "first_name": first,
                    "last_name": last,
                    "graduation_year": grad,
                    "active": active,
                    "bonus_percentage": bonus,
                    "dob": datetime.date(grad - 18, (len(first) % 12) + 1, (len(last) % 27) + 1),
                    "description": "Seed data",
                },
            )
            volunteers.append(volunteer)
        return volunteers

    def _seed_friends(self):
        friends = []
        for first, last, active in MILAL_FRIENDS:
            friend, _ = MilalFriend.objects.update_or_create(
                id=seed_id("friend", first, last),
                defaults={
                    "first_name": first,
                    "last_name": last,
                    "active": active,
                    "dob": datetime.date(2000 + len(first), (len(last) % 12) + 1, 15),
                    "description": "Seed data",
                },
            )
            friends.append(friend)
        return friends

    def _seed_emails(self, volunteers):
        """Returns {volunteer.id: primary EmailAccount}"""
        primary = {}
        # Two active volunteers (Sarah Han, Caleb Lim) are left "to add" so the email group list has entries
        pending_group = {v.id for v in volunteers[-4:-2]}
        for volunteer, (first, last, _, _, _, extra) in zip(volunteers, VOLUNTEERS):
            addresses = [f"{first}.{last}@example.com".lower()]
            addresses += [f"{first}.{last}.alt{i}@example.com".lower() for i in range(1, extra + 1)]
            for address in addresses:
                account, _ = EmailAccount.objects.update_or_create(
                    id=seed_id("email", address),
                    defaults={
                        "email": address,
                        "display_name": f"{first} {last}",
                        "user": volunteer,
                        "group_added_at": None if volunteer.id in pending_group else timezone.now(),
                    },
                )
                primary.setdefault(volunteer.id, account)

        for address, display_name in UNLINKED_EMAILS:
            EmailAccount.objects.update_or_create(
                id=seed_id("email", address),
                defaults={"email": address, "display_name": display_name, "user": None},
            )
        return primary

    def _seed_hours(self, rng, volunteers, emails, include_today):
        today = timezone.localtime(timezone.now()).date()
        saturdays = recent_saturdays(today, SATURDAYS_BACK)
        count = 0

        def upsert(key, **fields):
            nonlocal count
            VolunteerHours.objects.update_or_create(id=seed_id("hours", *key), defaults=fields)
            count += 1

        def at(day, hour):
            return timezone.make_aware(datetime.datetime.combine(day, datetime.time(hour, rng.randint(0, 59))))

        for volunteer in volunteers:
            email = emails[volunteer.id]
            # Inactive volunteers only served long ago
            days = saturdays[-3:] if not volunteer.active else saturdays
            for day in days:
                if rng.random() < 0.7:
                    upsert(
                        ("agape", volunteer.id, day),
                        volunteer=volunteer,
                        email=email,
                        service_type=VolunteerHours.SATURDAY_AGAPE[0],
                        service_date=at(day - datetime.timedelta(days=365) if not volunteer.active else day, 9),
                        hours=VolunteerHours.SATURDAY_AGAPE[1],
                    )
            upsert(
                ("orientation", volunteer.id),
                volunteer=volunteer,
                email=email,
                service_type=VolunteerHours.ORIENTATION[0],
                service_date=at(saturdays[-1] - datetime.timedelta(days=7), 10),
                hours=2,
                description="New volunteer orientation",
            )

        # A couple of "other" entries with descriptions
        for volunteer in volunteers[:3]:
            upsert(
                ("other", volunteer.id),
                volunteer=volunteer,
                email=emails[volunteer.id],
                service_type=VolunteerHours.OTHER[0],
                service_date=at(saturdays[4] + datetime.timedelta(days=1), 13),
                hours=3,
                description="Christmas party setup",
            )

        # Check-ins from unlinked emails (volunteer is null until linked)
        for address, _ in UNLINKED_EMAILS:
            account = EmailAccount.objects.get(id=seed_id("email", address))
            for day in saturdays[:2]:
                upsert(
                    ("agape-unlinked", address, day),
                    volunteer=None,
                    email=account,
                    service_type=VolunteerHours.SATURDAY_AGAPE[0],
                    service_date=at(day, 9),
                    hours=VolunteerHours.SATURDAY_AGAPE[1],
                )

        if include_today:
            for volunteer in [v for v in volunteers if v.active][:6]:
                upsert(
                    ("agape-today", volunteer.id, today),
                    volunteer=volunteer,
                    email=emails[volunteer.id],
                    service_type=VolunteerHours.SATURDAY_AGAPE[0],
                    service_date=timezone.localtime(timezone.now()),
                    hours=VolunteerHours.SATURDAY_AGAPE[1],
                )
            # New volunteers who signed in but whose email isn't linked to a volunteer yet
            for address, _ in UNLINKED_EMAILS[:2]:
                upsert(
                    ("agape-unlinked-today", address, today),
                    volunteer=None,
                    email=EmailAccount.objects.get(id=seed_id("email", address)),
                    service_type=VolunteerHours.SATURDAY_AGAPE[0],
                    service_date=timezone.localtime(timezone.now()),
                    hours=VolunteerHours.SATURDAY_AGAPE[1],
                )
        return count

    def _seed_matches(self, rng, volunteers, friends):
        today = timezone.localtime(timezone.now()).date()
        active_volunteers = [v for v in volunteers if v.active]
        active_friends = [f for f in friends if f.active]
        count = 0

        for day in recent_saturdays(today, SATURDAYS_BACK):
            pool = rng.sample(active_volunteers, k=min(len(active_volunteers), len(active_friends)))
            for friend, volunteer in zip(active_friends, pool):
                match_id = seed_id("match", friend.id, day)
                # Friends attend ~80% of Saturdays; drop rows left by earlier seeds for absent weeks
                if rng.random() >= 0.8:
                    MilalMatching.objects.filter(id=match_id).delete()
                    continue
                # ~15% of the time a friend is a "self" match (volunteer=None)
                matched = None if rng.random() < 0.15 else volunteer
                MilalMatching.objects.update_or_create(
                    id=match_id, defaults={"milal_friend": friend, "volunteer": matched}
                )
                # match_date is auto_now_add, so backdate it with an update()
                MilalMatching.objects.filter(id=match_id).update(match_date=day)
                count += 1
        return count
