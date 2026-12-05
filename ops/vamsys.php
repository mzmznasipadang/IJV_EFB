<?php

const VAMSYS_TOKEN_URL = 'https://vamsys.io/oauth/token';

// false: vAMSYS unavailable (network error, 5xx, 429); null: request rejected or bad response.
function vamsysRequest(string $url, array $options): array|false|null
{
    $request = curl_init($url);
    curl_setopt_array($request, $options + [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => 15,
    ]);
    $body = curl_exec($request);
    $status = curl_getinfo($request, CURLINFO_HTTP_CODE);
    $data = is_string($body) && $status === 200 ? json_decode($body, true) : null;
    if (!is_array($data)) {
        error_log('vAMSYS request failed for ' . $url . ' (HTTP ' . $status . ')');
        return !is_string($body) || $status >= 500 || $status === 429 ? false : null;
    }
    return $data;
}

function vamsysInboxConfig(): ?array
{
    if (getenv('ACARS_STAFF_INBOX_ENABLED') !== '1') return null;
    $clientId = getenv('VAMSYS_OPS_CLIENT_ID');
    $secret = getenv('VAMSYS_OPS_CLIENT_SECRET');
    $rankId = filter_var(getenv('VAMSYS_ACARS_STAFF_RANK_ID'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    return $clientId && $secret && $rankId !== false ? [$clientId, $secret, $rankId] : null;
}

// null means the provider could not be checked; only true grants access.
function vamsysInboxAccess(array $session): ?bool
{
    $config = vamsysInboxConfig();
    $pilotId = $session['vamsys_pilot_id'] ?? null;
    $userId = $session['vamsys_user_id'] ?? null;
    $airlineId = $session['vamsys_airline_id'] ?? null;
    if ($config === null || !is_int($pilotId) || !is_int($userId) || !is_int($airlineId)) return false;

    [$clientId, $secret, $rankId] = $config;
    $token = vamsysRequest(VAMSYS_TOKEN_URL, [
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => ['Accept: application/json', 'Content-Type: application/x-www-form-urlencoded'],
        CURLOPT_POSTFIELDS => http_build_query([
            'grant_type' => 'client_credentials',
            'client_id' => $clientId,
            'client_secret' => $secret,
            'scope' => 'ops:read',
        ]),
        CURLOPT_TIMEOUT => 7,
    ]);
    $accessToken = $token['access_token'] ?? null;
    if (!is_string($accessToken) || $accessToken === '') return null;

    $profile = vamsysRequest('https://vamsys.io/api/v3/operations/pilots/' . $pilotId, [
        CURLOPT_HTTPHEADER => ['Accept: application/json', 'Authorization: Bearer ' . $accessToken],
        CURLOPT_TIMEOUT => 7,
    ]);
    $pilot = $profile['data'] ?? null;
    if (!is_array($pilot)) return null;

    return vamsysInboxAllowed($pilot, $pilotId, $userId, $airlineId, $rankId);
}

function vamsysInboxAllowed(array $pilot, int $pilotId, int $userId, int $airlineId, int $rankId): bool
{
    return ($pilot['id'] ?? null) === $pilotId
        && ($pilot['user_id'] ?? null) === $userId
        && ($pilot['airline_id'] ?? null) === $airlineId
        && ($pilot['honorary_rank_id'] ?? null) === $rankId
        && ($pilot['airline_ban'] ?? null) === false
        && ($pilot['platform_ban'] ?? null) === false
        && ($pilot['permanent_remove'] ?? null) === false
        && array_key_exists('frozen_date', $pilot) && $pilot['frozen_date'] === null
        && array_key_exists('deleted_at', $pilot) && $pilot['deleted_at'] === null;
}
