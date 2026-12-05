<?php
// Hoppie ACARS client for the EFB endpoints. The Go poller shares its on-disk log format.
const ACARS_LOG_DIR = '/var/lib/ijv-acars';

function hoppie_station(): string {
    return getenv('HOPPIE_STATION') ?: 'IJVOPS';
}

// Returns Hoppie's reply body, or false on network failure. Hoppie answers HTTP 200 for errors too.
function hoppie_request(string $type, string $to, string $packet = ''): string|false {
    $logon = getenv('HOPPIE_LOGON') ?: '';
    if ($logon === '') return false;
    return @file_get_contents('https://www.hoppie.nl/acars/system/connect.html', false, stream_context_create(['http' => [
        'method' => 'POST',
        'timeout' => 15,
        'header' => "Content-Type: application/x-www-form-urlencoded\r\nUser-Agent: WebEFBFlightDeck/2.0\r\n",
        'content' => http_build_query(['logon' => $logon, 'from' => hoppie_station(), 'to' => $to, 'type' => $type, 'packet' => $packet]),
    ]]));
}

function hoppie_ok(string|false $reply): bool {
    return $reply !== false && str_starts_with(strtolower(trim($reply)), 'ok');
}

function acars_telex_text(mixed $text): ?string {
    if (!is_string($text)) return null;
    $text = strtoupper(trim(preg_replace('/\s+/', ' ', $text)));
    return preg_match('/^[\x20-\x7A\x7C\x7E]{1,1500}$/D', $text) ? $text : null;
}

function acars_log_file(string $callsign): ?string {
    return preg_match('/^[A-Z0-9]{3,8}$/D', $callsign) ? ACARS_LOG_DIR . "/$callsign.json" : null;
}

function acars_read(string $callsign): string {
    $file = acars_log_file($callsign);
    return $file === null ? '[]' : (acars_read_file($file) ?: '[]');
}

function acars_read_file(string $file): string|false {
    $handle = @fopen($file, 'r');
    if (!$handle) return is_file($file) ? false : '[]';
    $json = flock($handle, LOCK_SH) ? stream_get_contents($handle) : false;
    fclose($handle);
    return $json === '' ? '[]' : $json;
}

// Keeps the newest 50 entries per callsign: {time, dir: up|down, type, text}
function acars_log(string $callsign, string $dir, string $type, string $text): void {
    $file = acars_log_file($callsign);
    if (!$file || !is_dir(ACARS_LOG_DIR)) return;
    $handle = fopen($file, 'c+');
    if (!$handle) return;
    if (!flock($handle, LOCK_EX)) {
        fclose($handle);
        return;
    }
    $old = stream_get_contents($handle) ?: '';
    $entries = json_decode($old ?: '[]', true) ?: [];
    $entries[] = ['time' => time(), 'dir' => $dir, 'type' => $type, 'text' => $text];
    $json = json_encode(array_slice($entries, -50));
    rewind($handle);
    // Overwrite, then cut the tail; a failed write puts the old log back instead of leaving it empty.
    if (fwrite($handle, $json) === strlen($json)) {
        ftruncate($handle, strlen($json));
    } else {
        rewind($handle);
        fwrite($handle, $old);
        ftruncate($handle, strlen($old));
    }
    flock($handle, LOCK_UN);
    fclose($handle);
}

function hoppie_send(string $to, string $text): string|true {
    $reply = hoppie_request('telex', $to, $text);
    if (!hoppie_ok($reply)) return $reply === false ? 'Hoppie ACARS did not respond.' : trim(substr($reply, 0, 200));
    acars_log($to, 'up', 'telex', $text);
    return true;
}
