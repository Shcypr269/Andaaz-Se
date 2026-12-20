FROM public.ecr.aws/lambda/python:3.12

RUN dnf install -y xz tar \
 && curl -sSL https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz \
    | tar -xJ --strip-components=1 -C /usr/local/bin --wildcards '*/ffmpeg' '*/ffprobe' \
 && chmod +x /usr/local/bin/ffmpeg /usr/local/bin/ffprobe \
 && dnf remove -y xz tar && dnf clean all

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

ENV WHISPER_MODEL_DIR=/opt/whisper-model
RUN python -c "from faster_whisper import WhisperModel; WhisperModel('base', device='cpu', compute_type='int8', download_root='/opt/whisper-model')"

COPY app.py .

CMD ["app.lambda_handler"]
