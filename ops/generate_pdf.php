<?php
session_start();
if (($_SESSION['authenticated'] ?? false) !== true) {
    http_response_code(401);
    exit('Sign in to the EFB before generating a PDF.');
}
session_write_close();

// 1. Configure production-ready error management and reporting limits
ini_set('display_errors', 0);
ini_set('display_startup_errors', 0);
error_reporting(E_ALL);

// 3. Receive raw stream payloads sent natively via JS fetch application/json 
$rawInput = file_get_contents('php://input');
$rawData = json_decode($rawInput, true);

// Fallback: Handle backward-compatible standard multi-part form payloads
if (!$rawData && isset($_POST['json_payload'])) {
    $rawData = json_decode($_POST['json_payload'], true);
}

// Exit immediately if payload execution criteria are missing
if (!is_array($rawData) || !is_array($rawData['general'] ?? null)) {
    header('HTTP/1.1 400 Bad Request');
    die("Error: Payload mapping failed. Ensure dispatch is downlinked first.");
}

// Preferred: the IJV WeasyPrint renderer (private ofp-renderer service). No fallback: any failure is a 502.
$renderUrl = getenv('OFP_RENDER_URL');
$renderToken = getenv('OFP_RENDER_TOKEN');
$payload = json_encode($rawData);
if ($renderUrl && $renderToken && $payload !== false && strlen($payload) <= 5 * 1024 * 1024) {
    $ch = curl_init($renderUrl);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'X-Render-Token: ' . $renderToken],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_MAXFILESIZE => 50 * 1024 * 1024,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
    ]);
    $pdf = curl_exec($ch);
    $status = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    if ($status === 200 && is_string($pdf) && str_starts_with($pdf, '%PDF')) {
        $g = $rawData['general'];
        $name = preg_replace('/[^A-Za-z0-9_.-]/', '', ($g['icao_airline'] ?? 'FLIGHT') . ($g['flight_number'] ?? 'PLAN')) . '_Briefing.pdf';
        header('Content-Type: application/pdf');
        header('Content-Disposition: inline; filename="' . $name . '"');
        header('Content-Length: ' . strlen($pdf));
        echo $pdf;
        exit;
    }
    error_log('OFP renderer unavailable (HTTP ' . $status . ' ' . curl_error($ch) . ')');
} else {
    error_log('OFP renderer not configured or payload too large');
}
http_response_code(502);
header('Content-Type: text/plain');
exit('The OFP renderer is unavailable. Try again shortly.');
