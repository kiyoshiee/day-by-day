# Szablony maili (Supabase → Authentication → Emails → Templates)

Mail jest po polsku albo po angielsku – zależnie od języka ustawionego w aplikacji. Aplikacja zapisuje go
przy koncie (`user_metadata.lang`) przy rejestracji, logowaniu i każdej zmianie języka; szablon go odczytuje
jako `{{ .Data.lang }}`. Konta bez zapisanego języka dostają wersję angielską.

Dla każdego szablonu: skopiuj **Subject** do pola tematu, a blok **HTML** do treści wiadomości, potem **Save changes**.
Fragmentów w podwójnych klamrach (`{{ … }}`) nie zmieniaj – to instrukcje dla Supabase.

---

## 1. Confirm signup (potwierdzenie konta)

**Subject:**
```
{{ if eq .Data.lang "pl" }}Potwierdź konto w Day by day{{ else }}Confirm your Day by day account{{ end }}
```

**HTML:**
```html
<div style="margin:0;padding:24px 12px;background:#f4f2fb;font-family:Arial,Helvetica,sans-serif;color:#1f1d2b">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e6e3f3">
    <div style="padding:22px 28px;background:#12121a;color:#ffffff;font-weight:800;font-size:20px;letter-spacing:-0.3px">
      <span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:#e11d48;margin-right:8px"></span>day by day.
    </div>
    <div style="padding:28px">
      {{ if eq .Data.lang "pl" }}
      <h1 style="margin:0 0 10px;font-size:22px">Witaj! 👋</h1>
      <p style="margin:0 0 22px;line-height:1.55;font-size:15px">Dziękujemy za założenie konta w <b>Day by day</b>. Kliknij przycisk, żeby potwierdzić adres e-mail i zacząć.</p>
      <p style="margin:0"><a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:13px 24px;background:#e11d48;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:15px">Potwierdź konto</a></p>
      {{ else }}
      <h1 style="margin:0 0 10px;font-size:22px">Welcome! 👋</h1>
      <p style="margin:0 0 22px;line-height:1.55;font-size:15px">Thanks for signing up to <b>Day by day</b>. Click the button to confirm your email address and get started.</p>
      <p style="margin:0"><a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:13px 24px;background:#e11d48;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:15px">Confirm account</a></p>
      {{ end }}
    </div>
    <div style="padding:16px 28px;background:#faf9fe;color:#8a87a0;font-size:12px;line-height:1.5">
      {{ if eq .Data.lang "pl" }}Jeśli to nie Ty zakładałeś konto, zignoruj tę wiadomość.{{ else }}If you didn’t sign up, you can ignore this email.{{ end }}
    </div>
  </div>
</div>
```

---

## 2. Reset password (reset hasła)

**Subject:**
```
{{ if eq .Data.lang "pl" }}Nowe hasło do Day by day{{ else }}Reset your Day by day password{{ end }}
```

**HTML:**
```html
<div style="margin:0;padding:24px 12px;background:#f4f2fb;font-family:Arial,Helvetica,sans-serif;color:#1f1d2b">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e6e3f3">
    <div style="padding:22px 28px;background:#12121a;color:#ffffff;font-weight:800;font-size:20px;letter-spacing:-0.3px">
      <span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:#e11d48;margin-right:8px"></span>day by day.
    </div>
    <div style="padding:28px">
      {{ if eq .Data.lang "pl" }}
      <h1 style="margin:0 0 10px;font-size:22px">Ustaw nowe hasło 🔑</h1>
      <p style="margin:0 0 22px;line-height:1.55;font-size:15px">Ktoś (pewnie Ty) poprosił o reset hasła do konta <b>{{ .Email }}</b>. Kliknij przycisk – aplikacja otworzy okno, w którym wpiszesz nowe hasło.</p>
      <p style="margin:0"><a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:13px 24px;background:#e11d48;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:15px">Ustaw nowe hasło</a></p>
      {{ else }}
      <h1 style="margin:0 0 10px;font-size:22px">Set a new password 🔑</h1>
      <p style="margin:0 0 22px;line-height:1.55;font-size:15px">Someone (probably you) asked to reset the password for <b>{{ .Email }}</b>. Click the button – the app will open a window where you can enter a new password.</p>
      <p style="margin:0"><a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:13px 24px;background:#e11d48;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:15px">Set new password</a></p>
      {{ end }}
    </div>
    <div style="padding:16px 28px;background:#faf9fe;color:#8a87a0;font-size:12px;line-height:1.5">
      {{ if eq .Data.lang "pl" }}Jeśli to nie Ty, zignoruj tę wiadomość – Twoje hasło się nie zmieni.{{ else }}If this wasn’t you, ignore this email – your password stays the same.{{ end }}
    </div>
  </div>
</div>
```

---

## 3. Change email address (zmiana adresu e-mail)

**Subject:**
```
{{ if eq .Data.lang "pl" }}Potwierdź nowy adres e-mail · Day by day{{ else }}Confirm your new email · Day by day{{ end }}
```

**HTML:**
```html
<div style="margin:0;padding:24px 12px;background:#f4f2fb;font-family:Arial,Helvetica,sans-serif;color:#1f1d2b">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e6e3f3">
    <div style="padding:22px 28px;background:#12121a;color:#ffffff;font-weight:800;font-size:20px;letter-spacing:-0.3px">
      <span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:#e11d48;margin-right:8px"></span>day by day.
    </div>
    <div style="padding:28px">
      {{ if eq .Data.lang "pl" }}
      <h1 style="margin:0 0 10px;font-size:22px">Zmiana adresu e-mail ✉️</h1>
      <p style="margin:0 0 22px;line-height:1.55;font-size:15px">Potwierdź zmianę adresu z <b>{{ .Email }}</b> na <b>{{ .NewEmail }}</b>.</p>
      <p style="margin:0"><a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:13px 24px;background:#e11d48;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:15px">Potwierdź zmianę</a></p>
      {{ else }}
      <h1 style="margin:0 0 10px;font-size:22px">Email change ✉️</h1>
      <p style="margin:0 0 22px;line-height:1.55;font-size:15px">Confirm changing your address from <b>{{ .Email }}</b> to <b>{{ .NewEmail }}</b>.</p>
      <p style="margin:0"><a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:13px 24px;background:#e11d48;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:15px">Confirm change</a></p>
      {{ end }}
    </div>
    <div style="padding:16px 28px;background:#faf9fe;color:#8a87a0;font-size:12px;line-height:1.5">
      {{ if eq .Data.lang "pl" }}Jeśli to nie Ty, zignoruj tę wiadomość.{{ else }}If this wasn’t you, ignore this email.{{ end }}
    </div>
  </div>
</div>
```
