#!/usr/bin/env bash
set -euo pipefail
umask 077

directory="$HOME/asistym-webhook"
mkdir -p "$directory"
chmod 700 "$directory"
if [ -e "$directory/credentials.env" ]; then
    echo "Credentials already exist; refusing to replace them."
    exit 1
fi

read -r -p 'Jenkins username: ' jenkins_user
read -r -s -p 'Jenkins API token: ' jenkins_token; echo
read -r -s -p 'Webhook Relay agent key: ' relay_key; echo
read -r -s -p 'Webhook Relay agent secret: ' relay_secret; echo
for value in "$jenkins_user" "$jenkins_token" "$relay_key" "$relay_secret"; do
    if [[ ! "$value" =~ ^[a-zA-Z0-9_.@-]+$ ]]; then
        echo 'A value is empty or contains unsupported characters; nothing was saved.'
        exit 1
    fi
done
webhook_secret=$(python3 -c 'import secrets; print(secrets.token_hex(32))')
{
    printf 'GITHUB_WEBHOOK_SECRET=%s\n' "$webhook_secret"
    printf 'JENKINS_TRIGGER_USER=%s\n' "$jenkins_user"
    printf 'JENKINS_TRIGGER_TOKEN=%s\n' "$jenkins_token"
    printf 'RELAY_KEY=%s\n' "$relay_key"
    printf 'RELAY_SECRET=%s\n' "$relay_secret"
} > "$directory/credentials.env"
chmod 600 "$directory/credentials.env"
unset jenkins_token relay_key relay_secret webhook_secret
echo 'Credentials saved privately. Do not share them in chat.'
