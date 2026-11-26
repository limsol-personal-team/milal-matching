import os

wsgi_app = "server.wsgi"
bind = f"0.0.0.0:{os.getenv('PORT')}"

# 2 processes × 4 threads: a slow request (a report send runs LibreOffice per volunteer) no longer blocks
# everyone else. Fits easily in the instance's 2 GB.
workers = 2
threads = 4
# Default is 30s, which killed report batches part-way. App Runner cuts requests at 120s anyway
timeout = 120
# One line per request in the App Runner logs (status codes, e.g. to spot 429s at Saturday check-in)
accesslog = "-"
