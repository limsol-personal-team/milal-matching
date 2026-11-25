"""Renders and sends the weekly announcement. Preview, test send and the real send all go through here."""
import base64
import re
from email.mime.image import MIMEImage
from email.utils import formataddr
from pathlib import Path

from django.conf import settings as django_settings
from django.core.mail import EmailMultiAlternatives
from django.template.loader import render_to_string
from django.utils.html import escape
from django.utils.safestring import mark_safe

LOGO_PATH = Path(__file__).resolve().parent / "assets" / "milal-logo.png"
LOGO_CID = "milal-logo"

# Ground-rule markup: !!text!! = red, ==text== = yellow highlight (matches the hand-written email)
_RED = re.compile(r"!!(.+?)!!")
_HIGHLIGHT = re.compile(r"==(.+?)==")


def _rule_html(line):
    html = escape(line)
    html = _RED.sub(r'<span style="color:#ff0000">\1</span>', html)
    html = _HIGHLIGHT.sub(r'<span style="background-color:#ffff00">\1</span>', html)
    return mark_safe(html)


def _rule_text(line):
    return _HIGHLIGHT.sub(r"\1", _RED.sub(r"\1", line))


def _contacts(text):
    contacts = []
    for line in text.splitlines():
        if not line.strip():
            continue
        name, _, phone = line.partition(":")
        phone = phone.strip()
        contacts.append({"name": name.strip(), "phone": phone, "tel": re.sub(r"[^\d+]", "", phone)})
    return contacts


def _unsubscribe_address(recipient):
    local, _, domain = recipient.partition("@")
    return f"{local}+unsubscribe@{domain}"


def _pick(week, field, default):
    """A week's override wins when set; None means "use the default" ("" is a deliberate blank)"""
    value = getattr(week, field, None) if week is not None else None
    return default if value is None else value


def build_context(announcement_settings, saturday, week=None):
    s = announcement_settings
    no_milal = bool(week and week.no_milal)
    return {
        "no_milal": no_milal,
        "saturday_label": saturday.strftime("%a %b ") + str(saturday.day),
        "class_name": s.class_name,
        "start_time": _pick(week, "start_time", s.default_start_time),
        "location": _pick(week, "location", s.default_location),
        "notice": _pick(week, "notice", s.default_notice),
        "closing": _pick(week, "closing", s.default_closing),
        "no_milal_message": _pick(week, "no_milal_message", s.default_no_milal_message),
        "ground_rules": [line for line in s.ground_rules.splitlines() if line.strip()],
        "contacts": _contacts(s.contacts),
        "verse": s.verse,
        "unsubscribe": _unsubscribe_address(s.recipient),
    }


def subject_for(announcement_settings, saturday, week=None):
    if week and week.no_milal:
        return f"No Milal this Saturday ({saturday.strftime('%b')} {saturday.day})"
    return announcement_settings.subject


def render_html(context, logo_src):
    context = {**context, "logo_src": logo_src, "ground_rules": [_rule_html(r) for r in context["ground_rules"]]}
    return render_to_string("announcements/weekly_email.html", context)


def render_text(context):
    c = context
    lines = ["Milal Weekly Announcements", ""]
    if c["no_milal"]:
        lines += ["NO MILAL THIS SATURDAY", c["saturday_label"], ""]
        if c["no_milal_message"]:
            lines += [c["no_milal_message"], ""]
    else:
        lines += ["THIS WEEK'S ACTIVITIES", c["class_name"]]
        lines += [f"{c['saturday_label']} @ {c['start_time']}" + (f" | {c['location']}" if c["location"] else ""), ""]
        for part in (c["notice"], c["closing"]):
            if part:
                lines += [part, ""]
        if c["ground_rules"]:
            lines += ["Ground Rules"] + [f"  - {_rule_text(r)}" for r in c["ground_rules"]] + [""]
    if c["contacts"]:
        lines += ["Questions, comments, concerns?", "Don't hesitate to contact any of us:"]
        lines += [f"{p['name']}: {p['phone']}" if p["phone"] else p["name"] for p in c["contacts"]] + [""]
    if c["verse"]:
        lines += [c["verse"], ""]
    lines += [
        f"If you'd like to be removed from the emailing list, send an email to {c['unsubscribe']}. "
        "You can send the request with no subject or body text.",
        "",
        "In Christ,",
        "Milal Staff ;)",
    ]
    return "\n".join(lines)


def logo_data_uri():
    return "data:image/png;base64," + base64.b64encode(LOGO_PATH.read_bytes()).decode()


def preview(announcement_settings, saturday, week=None):
    context = build_context(announcement_settings, saturday, week)
    return {
        "subject": subject_for(announcement_settings, saturday, week),
        "html": render_html(context, logo_data_uri()),
        "text": render_text(context),
        "recipient": announcement_settings.recipient,
    }


def build_message(announcement_settings, saturday, week=None, to=None, subject_prefix=""):
    s = announcement_settings
    context = build_context(s, saturday, week)
    sender = django_settings.EMAIL_HOST_USER or django_settings.DEFAULT_FROM_EMAIL
    message = EmailMultiAlternatives(
        subject=subject_prefix + subject_for(s, saturday, week),
        body=render_text(context),
        from_email=formataddr((s.from_name, sender)),
        to=[to or s.recipient],
    )
    message.attach_alternative(render_html(context, f"cid:{LOGO_CID}"), "text/html")
    # Logo travels inline, like the hand-written email's pasted image
    message.mixed_subtype = "related"
    logo = MIMEImage(LOGO_PATH.read_bytes(), "png")
    logo.add_header("Content-ID", f"<{LOGO_CID}>")
    logo.add_header("Content-Disposition", "inline", filename="milal-logo.png")
    message.attach(logo)
    return message
