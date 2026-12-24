# Wecing Auth REST API — Mobile App Integration Guide

This guide explains how the **Wecing App** authenticates users with the **Wecing** backend, stores and refreshes session tokens, and calls protected endpoints.

---

## 1. Environments & Base URLs

| Environment | Base URL Example | Notes |
| :--- | :--- | :--- |
| **Local Development** | `http://localhost:3000` (Android Emulator: `http://10.0.2.2:3000`) | Update port if `PORT` in `.env` differs |
| **Production** | `https://ham.ric/api` | Must use `https://` in production builds |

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

1. The mobile app (**iOS** via Google Sign-In SDK / **Android** via Credential Manager) signs the user in with Google and obtains a Google `idToken`.
2. The app sends `POST /api/auth/google` with `{ "idToken": "<google_id_token>" }`.
3. The backend verifies the Google token, finds the user by email in MySQL/MariaDB (`users`) or creates a new row if not found, records a hashed refresh token (`refresh_tokens`), and returns an **access token** (`900`s / 15 min) and **refresh token** (30 days, rotated on each refresh), plus user profile data.
4. The app stores tokens in secure platform storage — **iOS Keychain** (never `UserDefaults`) or **Android Keystore-backed encrypted storage** (e.g., DataStore + Tink, never plain `SharedPreferences`).
5. For protected API calls, the app attaches `Authorization: Bearer <accessToken>`.
6. If a protected call returns `401 Unauthorized` due to an expired access token, the app calls `POST /api/auth/refresh` once with the stored `refreshToken` to get a new token pair, saves both tokens to secure storage, and retries the original request. If refresh fails (`401`/`403`), clear stored tokens and route to the login screen.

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
  "refreshToken": "<opaque_refresh_token>",
  "expiresIn": 900,
  "user": {
    "id": 1,
    "email": "user@example.com",
    "name": "User Name",
    "avatarUrl": "https://example.com/avatar.png"
  }
}
```
> `user.name` and `user.avatarUrl` may be `null` if the Google ID token does not include `name` or `picture` claims.

**Common Error Responses:**
* `400 Bad Request` — Missing or invalid `idToken`
* `401 Unauthorized` — Invalid/expired Google ID token, or Google email is not verified

---

### 3.3 Refresh Access Token
Obtain a new access token and a **rotated** refresh token using a valid refresh token. The old refresh token is revoked immediately.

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
  "expiresIn": 900,
  "user": {
    "id": 1,
    "email": "user@example.com",
    "name": "User Name",
    "avatarUrl": "https://example.com/avatar.png"
  }
}
```

**Common Error Responses:**
* `400 Bad Request` — Missing `refreshToken`
* `401 Unauthorized` — Invalid, expired, or revoked refresh token, or user account not found (client should force re-login)

---

### 3.4 Get Current Authenticated User
Fetch the signed-in user's latest profile (`id`, `email`, `name`, `avatarUrl`) from the database using the bearer access token.

* **Endpoint:** `GET /api/auth/me`
* **Auth Required:** Yes (`Authorization: Bearer <accessToken>`)

**Success Response (`200 OK`):**
```json
{
  "user": {
    "id": 1,
    "email": "user@example.com",
    "name": "User Name",
    "avatarUrl": "https://example.com/avatar.png"
  }
}
```
> `user.name` and `user.avatarUrl` may be `null`. Because this endpoint reads from the database, it reflects profile updates immediately and returns `401` if the user account has been deleted.

**Common Error Responses:**
* `401 Unauthorized` — Missing, invalid, or expired access token, or user account not found

---

### 3.5 Logout / Revoke Refresh Token
Revoke the refresh token on the backend and clear local secure-storage tokens on the client.

* **Endpoint:** `POST /api/auth/logout`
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
  "loggedOut": true
}
```

**Common Error Responses:**
* `400 Bad Request` — Missing `refreshToken`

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
* **Session Startup & Caching:** Cache the `user` object (`id`, `email`, `name`, `avatarUrl`) locally for instant UI rendering on reopen. Call `GET /api/auth/me` in the background to refresh it; on `401`, refresh via `POST /api/auth/refresh` (saving **both** the new `accessToken` and rotated `refreshToken`) and retry. Do not log the user out on transient network/offline errors.
* **JSON Field Names:** All API response keys are already camelCase (`accessToken`, `refreshToken`, `expiresIn`, `loggedOut`, `user.id`, `user.email`, `user.name`, `user.avatarUrl`).

---

## 6. Android Implementation Checklist (Kotlin / Jetpack Compose)

* **Secure Token Storage:** Store `accessToken` and `refreshToken` encrypted with Android Keystore (e.g., DataStore + Tink); clear both on logout or refresh failure.
* **Google Sign-In:** Use **Credential Manager** (`GetGoogleIdOption`) to get the Google `idToken` and send it to `POST /api/auth/google`. Ensure the `profile` scope/info is available so `user.name` and `user.avatarUrl` are populated (treat both as nullable `String?`).
* **OkHttp Interceptor & Single-Flight Refresh:** Attach `Authorization: Bearer <accessToken>` via an OkHttp `Interceptor`. In an `Authenticator`, guard `POST /api/auth/refresh` with a lock/`synchronized` block so concurrent `401` responses trigger only one refresh call, save **both** the new `accessToken` and rotated `refreshToken`, and retry the failed request once (skip for `/api/auth/google`, `/api/auth/refresh`, and `/api/auth/logout`).
* **HTTPS & Local Dev:** Use `https://` in production (`hamric.co`). For local HTTP testing from the Android Emulator, use `http://10.0.2.2:3000` and allow cleartext traffic only in a `debug` `network_security_config.xml` — never in release builds.
* **Session Startup & Caching:** Cache the `user` object (`id`, `email`, `name`, `avatarUrl`) in DataStore or Room so the Home screen renders immediately on reopen. Validate in the background with `GET /api/auth/me` (triggering `/api/auth/refresh` on `401`); do not log the user out on offline/network errors.
* **JSON Field Names:** All API response keys are already camelCase (`accessToken`, `refreshToken`, `expiresIn`, `loggedOut`, `user.id`, `user.email`, `user.name`, `user.avatarUrl`).