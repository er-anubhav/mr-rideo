#!/bin/bash
set -e

DOMAIN="222.167.207.239.nip.io"
EMAIL="admin@$DOMAIN"
CERTS_DIR="$(pwd)/nginx/certs"

mkdir -p "$CERTS_DIR"

if [ ! -f "$CERTS_DIR/fullchain.pem" ] || [ ! -f "$CERTS_DIR/privkey.pem" ]; then
    echo "No existing SSL certificates found in $CERTS_DIR."
    echo "Generating temporary self-signed certificate for startup..."
    openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
        -keyout "$CERTS_DIR/privkey.pem" \
        -out "$CERTS_DIR/fullchain.pem" \
        -subj "/CN=$DOMAIN/O=MrRideo/C=US"
    echo "Self-signed certificate generated successfully."
fi

echo "To request a production Let's Encrypt SSL certificate via Certbot, run:"
echo "docker run -it --rm -v $(pwd)/nginx/certs:/etc/letsencrypt -v $(pwd)/nginx/certbot-www:/var/www/certbot certbot/certbot certonly --webroot -w /var/www/certbot -d $DOMAIN --email $EMAIL --agree-tos --non-interactive"
