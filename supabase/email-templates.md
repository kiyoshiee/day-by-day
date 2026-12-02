# Szablony maili (Supabase → Authentication → Emails → Templates)

Dla każdego szablonu: skopiuj **Subject** do pola „Subject heading”, a blok **HTML** do „Message body” (zakładka Source / HTML), potem **Save changes**.
Zmienne w podwójnych klamrach (np. `{{ .ConfirmationURL }}`) wstawia Supabase – nie zmieniaj ich.

---

## 1. Confirm signup (potwierdzenie konta)

**Subject:**
```
Potwierdź konto w Day by day · Confirm your Day by day account
```

**HTML:**
```html
<div style="margin:0;padding:24px 12px;background:#f4f2fb;font-family:Arial,Helvetica,sans-serif;color:#1f1d2b">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e6e3f3">
    <div style="padding:22px 28px;background:#12121a;color:#ffffff;font-weight:800;font-size:20px;letter-spacing:-0.3px">
      <span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:#e11d48;margin-right:8px"></span>day by day.
    </div>
    <div style="padding:28px">
      <h1 style="margin:0 0 10px;font-size:22px">Witaj! 👋</h1>
      <p style="margin:0 0 18px;line-height:1.55;font-size:15px">Dziękujemy za założenie konta w <b>Day by day</b>. Kliknij przycisk, żeby potwierdzić adres e-mail i zacząć.</p>
      <p style="margin:0 0 26px"><a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:13px 24px;background:#e11d48;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:15px">Potwierdź konto</a></p>
      <hr style="border:none;border-top:1px solid #ece9f6;margin:0 0 22px">
      <h2 style="margin:0 0 8px;font-size:17px">Welcome! 👋</h2>
      <p style="margin:0 0 18px;line-height:1.55;font-size:14px;color:#4a4760">Thanks for signing up to <b>Day by day</b>. Click the button to confirm your email address and get started.</p>
      <p style="margin:0 0 8px"><a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:11px 20px;background:#1f1d2b;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:14px">Confirm account</a></p>
    </div>
    <div style="padding:16px 28px;background:#faf9fe;color:#8a87a0;font-size:12px;line-height:1.5">
      Jeśli to nie Ty zakładałeś konto, zignoruj tę wiadomość.<br>If you didn’t sign up, you can ignore this email.
    </div>
  </div>
</div>
```

---

## 2. Reset password (reset hasła)

**Subject:**
```
Nowe hasło do Day by day · Reset your Day by day password
```

**HTML:**
```html
<div style="margin:0;padding:24px 12px;background:#f4f2fb;font-family:Arial,Helvetica,sans-serif;color:#1f1d2b">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e6e3f3">
    <div style="padding:22px 28px;background:#12121a;color:#ffffff;font-weight:800;font-size:20px;letter-spacing:-0.3px">
      <span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:#e11d48;margin-right:8px"></span>day by day.
    </div>
    <div style="padding:28px">
      <h1 style="margin:0 0 10px;font-size:22px">Ustaw nowe hasło 🔑</h1>
      <p style="margin:0 0 18px;line-height:1.55;font-size:15px">Ktoś (pewnie Ty) poprosił o reset hasła do konta <b>{{ .Email }}</b>. Kliknij przycisk – aplikacja otworzy okno, w którym wpiszesz nowe hasło.</p>
      <p style="margin:0 0 26px"><a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:13px 24px;background:#e11d48;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:15px">Ustaw nowe hasło</a></p>
      <hr style="border:none;border-top:1px solid #ece9f6;margin:0 0 22px">
      <h2 style="margin:0 0 8px;font-size:17px">Set a new password 🔑</h2>
      <p style="margin:0 0 18px;line-height:1.55;font-size:14px;color:#4a4760">Someone (probably you) asked to reset the password for <b>{{ .Email }}</b>. Click the button – the app will open a window where you can enter a new password.</p>
      <p style="margin:0 0 8px"><a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:11px 20px;background:#1f1d2b;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:14px">Set new password</a></p>
    </div>
    <div style="padding:16px 28px;background:#faf9fe;color:#8a87a0;font-size:12px;line-height:1.5">
      Jeśli to nie Ty, zignoruj tę wiadomość – Twoje hasło się nie zmieni.<br>If this wasn’t you, ignore this email – your password stays the same.
    </div>
  </div>
</div>
```

---

## 3. Change email address (zmiana adresu e-mail)

**Subject:**
```
Potwierdź nowy adres · Confirm your new email for Day by day
```

**HTML:**
```html
<div style="margin:0;padding:24px 12px;background:#f4f2fb;font-family:Arial,Helvetica,sans-serif;color:#1f1d2b">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e6e3f3">
    <div style="padding:22px 28px;background:#12121a;color:#ffffff;font-weight:800;font-size:20px;letter-spacing:-0.3px">
      <span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:#e11d48;margin-right:8px"></span>day by day.
    </div>
    <div style="padding:28px">
      <h1 style="margin:0 0 10px;font-size:22px">Zmiana adresu e-mail ✉️</h1>
      <p style="margin:0 0 18px;line-height:1.55;font-size:15px">Potwierdź zmianę adresu z <b>{{ .Email }}</b> na <b>{{ .NewEmail }}</b>.</p>
      <p style="margin:0 0 26px"><a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:13px 24px;background:#e11d48;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:15px">Potwierdź zmianę</a></p>
      <hr style="border:none;border-top:1px solid #ece9f6;margin:0 0 22px">
      <h2 style="margin:0 0 8px;font-size:17px">Email change ✉️</h2>
      <p style="margin:0 0 18px;line-height:1.55;font-size:14px;color:#4a4760">Confirm changing your address from <b>{{ .Email }}</b> to <b>{{ .NewEmail }}</b>.</p>
      <p style="margin:0 0 8px"><a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:11px 20px;background:#1f1d2b;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:14px">Confirm change</a></p>
    </div>
    <div style="padding:16px 28px;background:#faf9fe;color:#8a87a0;font-size:12px;line-height:1.5">
      Jeśli to nie Ty, zignoruj tę wiadomość.<br>If this wasn’t you, ignore this email.
    </div>
  </div>
</div>
```
