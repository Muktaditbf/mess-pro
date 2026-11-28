import "server-only";
import { auth, sheets } from "@googleapis/sheets";
import type { SheetsApi } from "./tab";

/** The Google service account the app writes with (env GOOGLE_SERVICE_ACCOUNT_JSON, server only). */
export function serviceAccount(): { email: string; key: string } | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const json = JSON.parse(raw) as {
      client_email?: string;
      private_key?: string;
    };
    return json.client_email && json.private_key
      ? { email: json.client_email, key: json.private_key }
      : null;
  } catch {
    console.error("GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON");
    return null;
  }
}

/** Signs in as the service account (null when it isn't configured). */
export function googleAuth(
  scope = "https://www.googleapis.com/auth/spreadsheets",
) {
  const account = serviceAccount();
  if (!account) return null;
  return new auth.JWT({
    email: account.email,
    key: account.key,
    scopes: [scope],
  });
}

export function googleSheetsApi(): SheetsApi | null {
  const client = googleAuth();
  if (!client) return null;
  const api = sheets({ version: "v4", auth: client });
  return {
    tabs: async (spreadsheetId) => {
      const res = await api.spreadsheets.get({
        spreadsheetId,
        fields: "sheets.properties(sheetId,title)",
      });
      return (res.data.sheets ?? []).map((s) => ({
        title: s.properties?.title ?? "",
        sheetId: s.properties?.sheetId ?? 0,
      }));
    },
    values: async (spreadsheetId, title) => {
      const res = await api.spreadsheets.values.get({
        spreadsheetId,
        range: `'${title.replace(/'/g, "''")}'`,
        valueRenderOption: "UNFORMATTED_VALUE",
      });
      return (res.data.values ?? []) as unknown[][];
    },
    batchUpdate: async (spreadsheetId, requests) => {
      await api.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: { requests },
      });
    },
  };
}

/** 429 → try later; 403/404 → the sheet isn't shared with us (or was deleted). */
export function sheetsErrorKind(
  error: unknown,
): "quota" | "no_access" | "other" {
  const e = error as {
    code?: number | string;
    status?: number;
    response?: { status?: number };
  };
  const code = Number(e?.code ?? e?.status ?? e?.response?.status);
  if (code === 429) return "quota";
  if (code === 403 || code === 404) return "no_access";
  return "other";
}
