<?php
require_once __DIR__ . '/dompdf/autoload.inc.php';
require_once __DIR__ . '/hoppie.php';
require_once __DIR__ . '/vamsys.php';

session_start();

// Strict Auth Enforcer: If unauthorized, boot back to root landing page
if (!isset($_SESSION['authenticated']) || $_SESSION['authenticated'] !== true) {
    header('Location: /index.php');
    exit;
}

// Handle Logout Command
if (isset($_GET['logout'])) {
    session_destroy();
    header('Location: /index.php');
    exit;
}

// Dedicated Backend Handler: Dynamic SimBrief Execution & PDF Streaming Bridge
if (isset($_GET['generate_pdf']) && isset($_GET['username'])) {
    // Sanitize input to prevent command injection vulnerabilities
    $username = preg_replace('/[^A-Za-z0-9_\-]/', '', $_GET['username']);
    if (empty($username)) {
        die("Invalid SimBrief username criteria provided.");
    }
    
    $output = [];
    $retval = null;
    
    // Invoke the headless Python process layer
    exec("python3 IJV.py " . escapeshellarg($username), $output, $retval);
    
    $targetFile = "operational_flight_plan.pdf";
    if ($retval === 0 && file_exists($targetFile)) {
        // Clear previous output buffers to avoid corrupting binary document
        if (ob_get_level()) ob_end_clean();
        
        header('Content-Type: application/pdf');
        header('Content-Disposition: inline; filename="IJV_OFP_' . $username . '.pdf"');
        header('Content-Length: ' . filesize($targetFile));
        header('Cache-Control: no-cache, no-store, must-revalidate');
        header('Pragma: no-cache');
        
        readfile($targetFile);
        @unlink($targetFile); // Safe housekeeping delete cycle
    } else {
        header('Content-Type: text/plain');
        echo "Operational Critical Failure: PDF Generation layer broken.\n";
        echo "Exit Exception Code: $retval\n";
        echo "Terminal Trace Logs:\n" . implode("\n", $output);
    }
    exit;
}

// Retrieve Profile values populated by landing page SSO response
$pilotName = "Capt. " . ($_SESSION['pilot_name'] ?? 'Pilot');
$pilotCallsign = $_SESSION['pilot_callsign'] ?? 'IJV';
$openAipKey = trim((string)getenv('OPENAIP_API_KEY'));

if (isset($_GET['openaip_tile'])) {
    session_write_close();
    if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
        header('Allow: GET');
        http_response_code(405);
        exit;
    }
    $tile = $_GET['openaip_tile'];
    if (!is_string($tile) || !preg_match('/\A(\d{1,2})\/(\d{1,6})\/(\d{1,6})\z/', $tile, $coords)) {
        http_response_code(400);
        exit;
    }
    [, $z, $x, $y] = array_map('intval', $coords);
    if ($z < 2 || $z > 19 || $x >= (1 << $z) || $y >= (1 << $z)) {
        http_response_code(400);
        exit;
    }
    if ($openAipKey === '') {
        http_response_code(503);
        exit;
    }

    $context = stream_context_create(['http' => [
        'timeout' => 6,
        'follow_location' => 0,
        'header' => ['X-OpenAIP-API-Key: ' . $openAipKey, 'Accept: image/png'],
    ]]);
    $maxBytes = 1024 * 1024;
    $png = @file_get_contents("https://api.tiles.openaip.net/api/data/openaip/$z/$x/$y.png", false, $context, 0, $maxBytes + 1);
    if ($png === false || strlen($png) > $maxBytes || !str_starts_with($png, "\x89PNG\r\n\x1a\n")) {
        http_response_code(502);
        exit;
    }
    header('Content-Type: image/png');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: private, max-age=3600');
    echo $png;
    exit;
}

// PHP keeps the session boundary; Go fetches and caches the aviation data.
function go_aviation_payload(string $path, int $timeout = 17): string|false {
    return @file_get_contents('http://weather-service:8080' . $path, false,
        stream_context_create(['http' => ['timeout' => $timeout, 'follow_location' => 0]]));
}

if (isset($_GET['sigmets'])) {
    session_write_close();
    header('Content-Type: application/json');
    $payload = go_aviation_payload('/sigmets');
    if ($payload === false) http_response_code(503);
    echo $payload === false ? '[]' : $payload;
    exit;
}

// The private inbox is not part of callsign history and requires a fresh staff check.
if (isset($_GET['acars_inbox'])) {
    session_write_close();
    header('Content-Type: application/json');
    header('Cache-Control: no-store');
    $method = $_SERVER['REQUEST_METHOD'];
    if ($method !== 'GET' && $method !== 'POST') {
        header('Allow: GET, POST');
        http_response_code(405);
        exit(json_encode(['error' => 'Method not allowed.']));
    }
    $staff = ($_SESSION['acars_pref'] ?? '') === 'hoppie' && getenv('HOPPIE_LOGON')
        ? vamsysInboxAccess($_SESSION)
        : false;
    if ($staff !== true) {
        http_response_code($staff === false ? 403 : 503);
        exit(json_encode(['error' => $staff === false ? 'Staff access required.' : 'Could not verify staff access with vAMSYS.']));
    }
    $inbox = acars_read_file(ACARS_LOG_DIR . '/.inbox.json');
    if ($inbox === false) {
        http_response_code(503);
        exit(json_encode(['error' => 'ACARS inbox is unavailable.']));
    }
    if ($method === 'POST') {
        $contentType = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '', 2)[0]));
        if ($contentType !== 'application/json') {
            http_response_code(415);
            exit(json_encode(['error' => 'Replies require a JSON request.']));
        }
        $body = json_decode(file_get_contents('php://input', false, null, 0, 8192), true);
        $to = $body['to'] ?? null;
        $text = acars_telex_text($body['text'] ?? null);
        if (!is_string($to) || $to === '' || $text === null) {
            http_response_code(400);
            exit(json_encode(['error' => 'Invalid reply recipient or message.']));
        }
        $messages = json_decode($inbox, true);
        if (!is_array($messages)) {
            http_response_code(503);
            exit(json_encode(['error' => 'ACARS inbox is unavailable.']));
        }
        if (!in_array($to, array_column($messages, 'from'), true)) {
            http_response_code(409);
            exit(json_encode(['error' => 'That sender is no longer in the Inbox. Cancel the reply and refresh.']));
        }
        // Staff replies go to Hoppie, not the pilot-facing callsign history.
        $reply = hoppie_request('telex', $to, $text);
        if (!hoppie_ok($reply)) {
            http_response_code(502);
            exit(json_encode(['error' => $reply === false
                ? 'Hoppie did not respond. Check before resending.'
                : 'Hoppie rejected the reply. Check the recipient before retrying.']));
        }
        exit(json_encode(['ok' => true]));
    }
    exit($inbox);
}

// Hoppie ACARS: telex uplink from the VA ops station, and the per-callsign log the poller writes.
// The logon code never leaves the server.
if (isset($_GET['hoppie'])) {
    session_write_close();
    header('Content-Type: application/json');
    if (!getenv('HOPPIE_LOGON')) {
        http_response_code(503);
        exit(json_encode(['error' => 'Hoppie ACARS is not configured on this EFB.']));
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        exit(acars_read(strtoupper((string)($_GET['callsign'] ?? ''))));
    }
    $body = json_decode(file_get_contents('php://input', false, null, 0, 8192), true);
    $to = strtoupper(trim((string)($body['to'] ?? '')));
    $text = acars_telex_text($body['text'] ?? null);
    if (!acars_log_file($to) || $text === null) {
        http_response_code(400);
        exit(json_encode(['error' => 'Invalid callsign or message.']));
    }
    $result = hoppie_send($to, $text);
    if ($result !== true) {
        http_response_code(502);
        exit(json_encode(['error' => $result]));
    }
    exit(json_encode(['ok' => true]));
}

// Diversion candidates from the private Go aviation data service.
if (isset($_GET['diversion_airports'])) {
    session_write_close();
    header('Content-Type: application/json');
    $lat = filter_var($_GET['lat'] ?? null, FILTER_VALIDATE_FLOAT);
    $lon = filter_var($_GET['lon'] ?? null, FILTER_VALIDATE_FLOAT);
    $radius = isset($_GET['radius']) ? filter_var($_GET['radius'], FILTER_VALIDATE_FLOAT) : 300.0;
    if ($lat === false || $lon === false || $radius === false || !is_finite($lat) || !is_finite($lon) || !is_finite($radius)
        || abs($lat) > 90 || abs($lon) > 180 || $radius < 1 || $radius > 600) {
        http_response_code(400);
        exit(json_encode(['error' => 'Invalid position or radius.']));
    }
    $query = http_build_query(['lat' => $lat, 'lon' => $lon, 'radius' => $radius]);
    $payload = go_aviation_payload('/diversion?' . $query, 34);
    if ($payload === false) {
        http_response_code(503);
        exit(json_encode(['error' => 'The airport catalogue is temporarily unavailable.']));
    }
    echo $payload;
    exit;
}

// Weather reports and airport coordinates from the private Go aviation data service.
if (isset($_GET['proxy_weather']) && isset($_GET['icao']) && isset($_GET['type'])) {
    session_write_close();
    header('Content-Type: application/json');
    $icaoCode = is_string($_GET['icao']) ? strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $_GET['icao'])) : '';
    $reqType = match ($_GET['type']) {
        'airport' => 'airport',
        'taf' => 'taf',
        default => 'metar',
    };
    $payload = go_aviation_payload("/$reqType?icao=$icaoCode");
    if ($payload === false && $reqType === 'airport') http_response_code(503);
    echo $payload === false ? '[]' : $payload;
    exit;
}

// Folder Directory Scanners
$checklistDir = dirname(__DIR__) . '/checklists'; 
$chartsDir = dirname(__DIR__) . '/charts';

function scanVectorDirectory($dirPath) {
    $tree = [];
    if (is_dir($dirPath)) {
        $subFolders = array_filter(glob($dirPath . '/*'), 'is_dir');
        foreach ($subFolders as $folder) {
            $folderName = basename($folder);
            $files = glob($folder . '/*.pdf');
            $fileList = [];
            foreach ($files as $file) {
                $fileList[] = ['name' => basename($file, '.pdf'), 'path' => str_replace(dirname(__DIR__), '', $file)];
            }
            if (!empty($fileList)) {
                $tree[] = ['folder' => $folderName, 'files' => $fileList];
            }
        }
        $rootFiles = glob($dirPath . '/*.pdf');
        if (!empty($rootFiles)) {
            $rootFileList = [];
            foreach ($rootFiles as $file) {
                $rootFileList[] = ['name' => basename($file, '.pdf'), 'path' => str_replace(dirname(__DIR__), '', $file)];
            }
            array_unshift($tree, ['folder' => 'General Library', 'files' => $rootFileList]);
        }
    }
    return $tree;
}

$structure = scanVectorDirectory($checklistDir);
$chartsStructure = scanVectorDirectory($chartsDir);
$uiManifest = __DIR__ . '/ui/.vite/manifest.json';
$uiEntry = is_file($uiManifest) ? (json_decode(file_get_contents($uiManifest), true)['src/main.jsx'] ?? null) : null;
if (!$uiEntry) {
    http_response_code(503);
    exit('The EFB frontend assets are missing. Build and deploy the Docker image to install them.');
}
$freshLogin = ($_SESSION['fresh_login'] ?? false) === true;
unset($_SESSION['fresh_login']);
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#eef0f4">
    <title>IJV Electronic Flight Bag</title>
    <script>
        (() => {
            let preference = 'system';
            try {
                const stored = localStorage.getItem('ijv-efb-appearance');
                if (stored === 'light' || stored === 'dark') preference = stored;
            } catch {}
            const dark = preference === 'dark' ||
                (preference === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
            document.documentElement.dataset.appearance = preference;
            document.documentElement.classList.toggle('dark', dark);
            document.querySelector('meta[name="theme-color"]').content = dark ? '#111824' : '#eef0f4';
        })();
    </script>
    <?php foreach ($uiEntry['css'] ?? [] as $stylesheet): ?>
        <link rel="stylesheet" href="/ops/ui/<?= htmlspecialchars($stylesheet) ?>">
    <?php endforeach; ?>
    <script type="module" src="/ops/ui/<?= htmlspecialchars($uiEntry['file']) ?>"></script>
</head>
<body>
    <div id="root"></div>
    <noscript>Enable JavaScript to use the EFB.</noscript>
    <script id="efb-config" type="application/json"><?= json_encode([
        'pilotName' => $pilotName,
        'pilotCallsign' => $pilotCallsign,
        'simbriefId' => $_SESSION['simbrief_id'] ?? '',
        'freshLogin' => $freshLogin,
        'acars' => ($_SESSION['acars_pref'] ?? '') === 'hoppie' && getenv('HOPPIE_LOGON'),
        'acarsInboxConfigured' => vamsysInboxConfig() !== null,
        'openAipAvailable' => $openAipKey !== '',
        'charts' => $chartsStructure,
        'checklists' => $structure,
    ], JSON_HEX_TAG | JSON_INVALID_UTF8_SUBSTITUTE) ?></script>
</body>
</html>
