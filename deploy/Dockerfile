FROM docker:29-cli
RUN apk add --no-cache python3 git ca-certificates
COPY deploy/updater.py /controller/updater.py
CMD ["python3", "-u", "/controller/updater.py"]
