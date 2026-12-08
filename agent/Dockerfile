FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

RUN useradd --uid 1000 --no-create-home --shell /usr/sbin/nologin agent

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY monitor_agent ./monitor_agent

USER agent
CMD ["python", "-m", "monitor_agent"]
