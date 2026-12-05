# fitcast.aican.cloud

Images are built on a Mac and loaded on the server, so the build never competes with the other projects there.
On the server: `/root/platforms/projects/fitcast` (`docker-compose.yml`, `.env` with secrets, `ACCESS.txt` with the
logins; the last two exist only there). Update, from `fitcast/`:

```bash
docker buildx build --platform linux/amd64 -t fitcast-api:prod --load .
docker buildx build --platform linux/amd64 -t fitcast-rec:prod --load recommendation-service
docker buildx build --platform linux/amd64 --build-arg NEXT_PUBLIC_API_URL=https://fitcast.aican.cloud/api -t fitcast-web:prod --load frontend
docker save fitcast-api:prod fitcast-rec:prod fitcast-web:prod | gzip | ssh root@31.97.72.56 'gunzip | docker load'
ssh root@31.97.72.56 'cd /root/platforms/projects/fitcast && docker compose up -d'
```

`nginx.conf` is the platform's `nginx/conf.d/fitcast.conf`; after a change: `docker exec nginx nginx -t && docker exec nginx nginx -s reload`.
