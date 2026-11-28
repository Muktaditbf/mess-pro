"use client";

// Replaces the root layout when it fails, so no styles, fonts or translations load: keep it plain and bilingual.
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="bn">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          maxWidth: 480,
          margin: "64px auto",
          padding: "0 16px",
          lineHeight: 1.5,
          colorScheme: "light dark",
        }}
      >
        <title>Mess Pro</title>
        <h1 style={{ fontSize: 24 }}>কিছু একটা সমস্যা হয়েছে</h1>
        <p>Something went wrong. Your data is safe.</p>
        <button
          type="button"
          onClick={() => retry()}
          style={{ minHeight: 48, padding: "0 20px", fontSize: 16 }}
        >
          আবার চেষ্টা করুন / Try again
        </button>
      </body>
    </html>
  );
}
