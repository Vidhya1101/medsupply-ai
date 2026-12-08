FROM python:3.11-slim
WORKDIR /app
COPY . .
RUN python supply_engine.py
ENV PORT=8080
EXPOSE 8080
CMD ["python", "server.py"]