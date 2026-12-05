#!/usr/bin/env python3
# 发送需求通知邮件 —— 走阿里云企业邮箱 SMTP
# 凭据从 ~/.workbuddy/secrets/mail.env 读取（权限 600，不放仓库里）
# 用法：python3 send_mail.py "主题" < 正文文件
#       python3 send_mail.py "主题" --body "正文"

import os
import sys
import ssl
import smtplib
from email.message import EmailMessage
from email.utils import formataddr, formatdate
from pathlib import Path

ENV_PATH = Path.home() / ".workbuddy" / "secrets" / "mail.env"


def load_env(path=ENV_PATH):
    conf = {}
    if not path.exists():
        return conf
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        conf[k.strip()] = v.strip().strip('"').strip("'")
    return conf


def main():
    if len(sys.argv) < 2:
        print("usage: send_mail.py <subject> [--body TEXT]")
        return 2

    subject = sys.argv[1]
    if "--body" in sys.argv:
        body = sys.argv[sys.argv.index("--body") + 1]
    else:
        body = sys.stdin.read()

    conf = load_env()
    user = conf.get("MAIL_USER")
    pwd = conf.get("MAIL_PASS")
    to = conf.get("MAIL_TO") or user
    host = conf.get("MAIL_HOST", "smtp.qiye.aliyun.com")
    port = int(conf.get("MAIL_PORT", "465"))

    if not user or not pwd:
        print("MISSING_CREDENTIALS: 未配置 MAIL_USER / MAIL_PASS")
        return 3

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = formataddr(("China景区游玩通", user))
    msg["To"] = to
    msg["Date"] = formatdate(localtime=True)
    msg.set_content(body, subtype="plain", charset="utf-8")

    ctx = ssl.create_default_context()
    with smtplib.SMTP_SSL(host, port, timeout=25, context=ctx) as s:
        s.login(user, pwd)
        s.send_message(msg)

    print("SENT to %s via %s" % (to, host))
    return 0


if __name__ == "__main__":
    sys.exit(main())
