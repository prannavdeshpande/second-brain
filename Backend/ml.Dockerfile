# The AI service: reading files, search and answers.
FROM python:3.12-slim
# HOME is in the volume, so the built-in search model is downloaded only once.
ENV PYTHONUNBUFFERED=1 HOME=/data
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./
RUN useradd --no-create-home app && mkdir /data && chown app /data
USER app
VOLUME /data
EXPOSE 8000
CMD ["python", "main.py"]
