# Wecing Auth REST API — iOS Integration Guide

This guide explains how the **Wecing App** authenticates users with the **Wecing** backend, stores and refreshes session tokens, and calls protected endpoints.

---

## 1. Environments & Base URLs

| Environment | Base URL Example | Notes |
| :--- | :--- | :--- |
| **Local Development** | `http://localhost:3000` (or `http://127.0.0.1:3000`) | Update port if `PORT` in `.env` differs |
| **Production** | `https://api.hamric.co` (or `https://hamric.co`) | Must use `https://` in production iOS builds |

### Required Headers
Send these headers on JSON requests:

```http
Content-Type: application/json
Accept: application/json
```

Send this header on endpoints that require authentication:

```http
Authorization: Bearer <accessToken>
```

---

## 2. Authentication Flow Overview (Google Sign-In + JWT)

1. The iOS app signs the user in with **Google Sign-In SDK** and obtains a Google `idToken`.
2. The iOS app sends `POST /api/auth/google` with `{ "idToken": "<google_id_token>" }`.
3. The backend verifies the Google token, creates or updates the user in MariaDB (`users`), records a hashed refresh token (`refresh_tokens`), and returns an **access token** (short-lived) and **refresh token** (longer-lived), plus user profile data.
4. The iOS app stores tokens securely in the **iOS Keychain** (never in `UserDefaults`).
5. For protected API calls, the iOS app attaches `Authorization: Bearer <accessToken>`.
6. If a protected call returns `401 Unauthorized` due to an expired access token, the iOS app calls `POST /api/auth/refresh` once with the stored `refreshToken` to get a new token pair, saves them to Keychain, and retries the original request. If refresh fails (`401`/`403`), clear Keychain tokens and route to the login screen.

---

## 3. Endpoints

### 3.1 Health Check
Verify the server is reachable.

* **Endpoint:** `GET /api/health`
* **Auth Required:** No

**Success Response (`200 OK`):**
```json
{
  "status": "ok"
}
```

---

### 3.2 Sign In with Google
Exchange a Google ID token for Wecing backend session tokens.

* **Endpoint:** `POST /api/auth/google`
* **Auth Required:** No

**Request Body:**
```json
{
  "idToken": "<google_id_token>"
}
```

**Success Response (`200 OK`):**
```json
{
  "accessToken": "<jwt_access_token>",
  "refreshToken": "<jwt_or_opaque_refresh_token>",
  "expiresIn": 900,
  "user": {
    "id": 1,
    "email": "user@example.com",
    "name": "User Name",
    "avatarUrl": "[https://example.com/avatar.png](https://example.com/avatar.png)"
  }
}
```

**Common Error Responses:**
* `400 Bad Request` — Missing or malformed `idToken`
* `401 Unauthorized` — Invalid or expired Google ID token

---

### 3.3 Refresh Access Token
Obtain a new access token (and rotated refresh token, if enabled) using a valid refresh token.

* **Endpoint:** `POST /api/auth/refresh`
* **Auth Required:** No (uses `refreshToken` in request body)

**Request Body:**
```json
{
  "refreshToken": "<stored_refresh_token>"
}
```

**Success Response (`200 OK`):**
```json
{
  "accessToken": "<new_jwt_access_token>",
  "refreshToken": "<new_refresh_token>",
  "expiresIn": 900
}
```

**Common Error Responses:**
* `400 Bad Request` — Missing `refreshToken`
* `401 Unauthorized` — Invalid, expired, or revoked refresh token (iOS should force re-login)

---

### 3.4 Get Current Authenticated User
Fetch the signed-in user's profile using the bearer access token.

* **Endpoint:** `GET /api/auth/me` *(or your protected user endpoint, e.g. `GET /api/users/me`)*
* **Auth Required:** Yes (`Authorization: Bearer <accessToken>`)

**Success Response (`200 OK`):**
```json
{
  "user": {
    "id": 1,
    "email": "user@example.com",
    "name": "User Name",
    "avatarUrl": "[https://example.com/avatar.png](https://example.com/avatar.png)"
  }
}
```

**Common Error Responses:**
* `401 Unauthorized` — Missing, invalid, or expired access token

---

### 3.5 Logout / Revoke Refresh Token
Revoke the refresh token on the backend and clear local Keychain tokens on Client.

* **Endpoint:** `POST /api/auth/logout`
* **Auth Required:** Optional / Bearer recommended (`Authorization: Bearer <accessToken>`)

**Request Body:**
```json
{
  "refreshToken": "<stored_refresh_token>"
}
```

**Success Response (`200 OK`):**
```json
{
  "message": "Logged out"
}
```

---

## 4. Standard Error Format & HTTP Status Codes

| Status Code | Meaning for Client|
| :--- | :--- |
| `200` / `201` | Request succeeded; decode response JSON |
| `400` | Invalid request payload or missing field; show validation message |
| `401` | Access token expired/invalid (try `/api/auth/refresh` once), or refresh token invalid (log out to login screen) |
| `403` | Authenticated user is not allowed to perform the action |
| `404` | Endpoint or requested resource not found |
| `429` | Rate limit hit; back off and retry later |
| `500` | Server/database error; show generic retry message and log details for debugging |

Example error payload:
```json
{
  "error": "Invalid or expired token"
}
```

---

## 5. iOS Implementation Checklist (Swift / SwiftUI)

* **Keychain Storage:** Save `accessToken` and `refreshToken` in the iOS Keychain; delete both on logout or refresh failure.
* **Single-Flight Refresh:** Coalesce concurrent `401` responses so multiple simultaneous requests do not trigger duplicate `/api/auth/refresh` calls at the same time.
* **HTTPS & App Transport Security:** Use `https://` for production (`hamric.co`). Only allow local HTTP during development if needed, never in release builds.
* **Date & Field Decoding:** Match snake_case vs. camelCase JSON keys (`avatar_url` vs. `avatarUrl`, `expires_in` vs. `expiresIn`) using `Codable` `CodingKeys` or `JSONDecoder.keyDecodingStrategy`.