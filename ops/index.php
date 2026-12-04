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

// International SIGMETs (aviationweather.gov isigmet excludes US domestic), cached 5 min for all crews
if (isset($_GET['sigmets'])) {
    session_write_close();
    header('Content-Type: application/json');
    $cacheFile = sys_get_temp_dir() . '/ijv_efb_isigmet.json';
    if (!is_file($cacheFile) || filemtime($cacheFile) < time() - 300) {
        $fresh = @file_get_contents('https://aviationweather.gov/api/data/isigmet?format=json', false,
            stream_context_create(["http" => ["timeout" => 15, "user_agent" => "WebEFBFlightDeck/2.0"]]));
        if ($fresh !== false && is_array(json_decode($fresh, true))) file_put_contents($cacheFile, $fresh, LOCK_EX);
    }
    $cached = @file_get_contents($cacheFile);
    if ($cached === false) http_response_code(503);
    echo $cached ?: '[]';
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

// Diversion candidates: nearest large/medium airports with a 4-letter ICAO and their runways (OurAirports, cached 7 days)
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
    $openCatalogue = function (string $name, string $cacheFile, string $header) {
        if (!is_file($cacheFile) || filemtime($cacheFile) < time() - 7 * 86400) {
            $fresh = @file_get_contents(
                "https://davidmegginson.github.io/ourairports-data/{$name}.csv",
                false,
                stream_context_create(["http" => ["timeout" => 15, "user_agent" => "WebEFBFlightDeck/2.0"]])
            );
            if ($fresh !== false && strlen($fresh) > 100000 && str_starts_with($fresh, $header)) {
                $tempFile = tempnam(sys_get_temp_dir(), 'ijv_airports_');
                if ($tempFile !== false) {
                    if (file_put_contents($tempFile, $fresh) !== strlen($fresh) || !rename($tempFile, $cacheFile)) {
                        unlink($tempFile);
                    }
                }
            }
        }
        $handle = @fopen($cacheFile, 'r');
        return $handle === false ? [null, []] : [$handle, array_flip(fgetcsv($handle, 0, ',', '"', '') ?: [])];
    };
    $unavailable = function ($handle) {
        if ($handle) fclose($handle);
        http_response_code(503);
        exit(json_encode(['error' => 'The airport catalogue is temporarily unavailable.']));
    };

    [$catalog, $columns] = $openCatalogue('airports', sys_get_temp_dir() . '/ijv_efb_ourairports.csv', '"id","ident",');
    if (!$catalog || array_diff(['id', 'ident', 'type', 'name', 'latitude_deg', 'longitude_deg', 'elevation_ft', 'icao_code'], array_keys($columns))) {
        $unavailable($catalog);
    }
    $candidates = [];
    $distances = [];
    $toRad = M_PI / 180;
    while (($row = fgetcsv($catalog, 0, ',', '"', '')) !== false) {
        $type = $row[$columns['type']] ?? '';
        if ($type !== 'large_airport' && $type !== 'medium_airport') continue;
        $icao = $row[$columns['icao_code']] ?? '';
        if (!preg_match('/^[A-Z]{4}$/D', $icao)) $icao = $row[$columns['ident']] ?? '';
        if (!preg_match('/^[A-Z]{4}$/D', $icao)) continue;
        $aLat = $row[$columns['latitude_deg']] ?? '';
        $aLon = $row[$columns['longitude_deg']] ?? '';
        if (!is_numeric($aLat) || !is_numeric($aLon)) continue;
        $aLat = (float)$aLat;
        $aLon = (float)$aLon;
        $h = sin(($aLat - $lat) * $toRad / 2) ** 2 + cos($lat * $toRad) * cos($aLat * $toRad) * sin(($aLon - $lon) * $toRad / 2) ** 2;
        $distance = 2 * 3440.065 * asin(min(1, sqrt($h)));
        if ($distance > $radius) continue;
        $id = $row[$columns['id']] ?? '';
        $elevation = $row[$columns['elevation_ft']] ?? '';
        $distances[$id] = $distance;
        $candidates[$id] = [
            'icao' => $icao, 'name' => $row[$columns['name']] ?? '', 'lat' => $aLat, 'lon' => $aLon,
            'elevationFt' => is_numeric($elevation) ? (int)$elevation : null, 'type' => $type, 'runways' => [],
        ];
    }
    fclose($catalog);
    asort($distances);
    $candidates = array_intersect_key($candidates, array_slice($distances, 0, 40, true));

    [$runways, $columns] = $openCatalogue('runways', sys_get_temp_dir() . '/ijv_efb_ourairports_runways.csv', '"id","airport_ref",');
    if (!$runways || array_diff(['airport_ref', 'length_ft', 'width_ft', 'surface', 'lighted', 'closed', 'le_ident', 'he_ident'], array_keys($columns))) {
        $unavailable($runways);
    }
    while (($row = fgetcsv($runways, 0, ',', '"', '')) !== false) {
        $ref = $row[$columns['airport_ref']] ?? '';
        if (!isset($candidates[$ref])) continue;
        $length = $row[$columns['length_ft']] ?? '';
        $width = $row[$columns['width_ft']] ?? '';
        $candidates[$ref]['runways'][] = [
            'ident' => trim(($row[$columns['le_ident']] ?? '') . '/' . ($row[$columns['he_ident']] ?? ''), '/'),
            'lengthFt' => is_numeric($length) ? (int)$length : null,
            'widthFt' => is_numeric($width) ? (int)$width : null,
            'surface' => $row[$columns['surface']] ?? '',
            'lighted' => ($row[$columns['lighted']] ?? '') === '1',
            'closed' => ($row[$columns['closed']] ?? '') === '1',
        ];
    }
    fclose($runways);
    // Nearest first, as the client re-ranks anyway
    $nearest = [];
    foreach (array_keys(array_intersect_key($distances, $candidates)) as $id) $nearest[] = $candidates[$id];
    echo json_encode($nearest, JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

// CORSWeather Proxy Module
if (isset($_GET['proxy_weather']) && isset($_GET['icao']) && isset($_GET['type'])) {
    session_write_close();
    header('Content-Type: application/json');
    $icaoCode = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $_GET['icao']));
    if ($_GET['type'] === 'airport') {
        if (!preg_match('/^[A-Z0-9]{4}$/D', $icaoCode)) {
            echo json_encode([]);
            exit;
        }
        $cacheFile = sys_get_temp_dir() . '/ijv_efb_ourairports.csv';
        if (!is_file($cacheFile) || filemtime($cacheFile) < time() - 7 * 86400) {
            $fresh = @file_get_contents(
                'https://davidmegginson.github.io/ourairports-data/airports.csv',
                false,
                stream_context_create(["http" => ["timeout" => 15, "user_agent" => "WebEFBFlightDeck/2.0"]])
            );
            if ($fresh !== false && strlen($fresh) > 100000 && str_starts_with($fresh, '"id","ident",')) {
                $tempFile = tempnam(sys_get_temp_dir(), 'ijv_airports_');
                if ($tempFile !== false) {
                    if (file_put_contents($tempFile, $fresh) !== strlen($fresh) || !rename($tempFile, $cacheFile)) {
                        unlink($tempFile);
                    }
                }
            }
        }

        $airport = [];
        $catalog = @fopen($cacheFile, 'r');
        if ($catalog === false) {
            http_response_code(503);
        } else {
            $columns = array_flip(fgetcsv($catalog, 0, ',', '"', '') ?: []);
            if (!isset($columns['icao_code'], $columns['ident'], $columns['latitude_deg'], $columns['longitude_deg'])) {
                http_response_code(503);
            } else {
                while (($row = fgetcsv($catalog, 0, ',', '"', '')) !== false) {
                    $officialCode = $row[$columns['icao_code']] ?? '';
                    $ident = $row[$columns['ident']] ?? '';
                    if ($officialCode !== $icaoCode && ($officialCode !== '' || $ident !== $icaoCode)) continue;
                    $lat = $row[$columns['latitude_deg']] ?? '';
                    $lon = $row[$columns['longitude_deg']] ?? '';
                    if (is_numeric($lat) && is_numeric($lon) && abs((float)$lat) <= 90 && abs((float)$lon) <= 180) {
                        $airport = [["icaoId" => $icaoCode, "lat" => (float)$lat, "lon" => (float)$lon]];
                        if ($officialCode === $icaoCode) break;
                    }
                }
            }
            fclose($catalog);
        }
        echo json_encode($airport);
        exit;
    }
    $reqType = ($_GET['type'] === 'taf') ? 'taf' : 'metar';
    $targetUrl = "https://aviationweather.gov/api/data/{$reqType}?ids={$icaoCode}&format=json";
    
    $streamOptions = [
        "http" => [
            "method" => "GET",
            "header" => "User-Agent: WebEFBFlightDeck/2.0 (Simulated Operations Framework)\r\n"
        ]
    ];
    $networkContext = stream_context_create($streamOptions);
    $apiPayload = @file_get_contents($targetUrl, false, $networkContext);
    echo ($apiPayload === false || trim($apiPayload) === '') ? json_encode([]) : $apiPayload;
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
