FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .

# Install XGBoost separately to avoid resolving its optional/extra dependencies.
RUN pip install --no-cache-dir --index-url https://pypi.org/simple --no-deps xgboost==3.2.0 \
    && grep -ivE '^[[:space:]]*xgboost([[:space:]]*([<=>!~].*)?)?[[:space:]]*$' requirements.txt > /tmp/requirements.txt \
    && pip install --no-cache-dir --index-url https://pypi.org/simple -r /tmp/requirements.txt

ARG CACHEBUST=1
RUN echo "Busting cache: $CACHEBUST"
COPY app/ ./app/

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
