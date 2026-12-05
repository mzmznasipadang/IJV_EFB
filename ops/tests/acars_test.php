<?php
// Plain-assert checks for the ACARS helpers and staff gate: php ops/tests/acars_test.php [ops-dir]
declare(strict_types=1);

$ops = $argv[1] ?? __DIR__ . '/..';
require $ops . '/hoppie.php';
require $ops . '/vamsys.php';

function check(bool $ok, string $what): void {
    if (!$ok) {
        fwrite(STDERR, "FAIL: $what\n");
        exit(1);
    }
}

// acars_telex_text
foreach ([null, 42, ['A'], '', "  \n\t ", str_repeat('A', 1501), 'A{B', 'A}B', 'CAFÉ', "A\x01B"] as $bad) {
    check(acars_telex_text($bad) === null, 'telex rejects ' . var_export($bad, true));
}
check(acars_telex_text('  hello   world ') === 'HELLO WORLD', 'telex uppercases and trims');
check(acars_telex_text("line\none\t two") === 'LINE ONE TWO', 'telex collapses whitespace');
check(acars_telex_text(str_repeat('a', 1500)) === str_repeat('A', 1500), 'telex accepts 1500 chars');
check(acars_telex_text('QNH 1013/FL350 | ~OK') === 'QNH 1013/FL350 | ~OK', 'telex keeps punctuation');

// acars_log_file expects an already-uppercased callsign
check(acars_log_file('IJV123') === ACARS_LOG_DIR . '/IJV123.json', 'log file accepts IJV123');
check(acars_log_file('ABCDEFGH') !== null, 'log file accepts 8 chars');
foreach (['../x', 'AB', 'ABCDEFGHI', 'ijv123', 'IJV/12', "IJV1\n", ''] as $bad) {
    check(acars_log_file($bad) === null, 'log file rejects ' . var_export($bad, true));
}

// vamsysInboxAllowed: only an exact staff profile with explicit false/null flags passes
$staff = [
    'id' => 10, 'user_id' => 20, 'airline_id' => 30, 'honorary_rank_id' => 5,
    'airline_ban' => false, 'platform_ban' => false, 'permanent_remove' => false,
    'frozen_date' => null, 'deleted_at' => null,
];
$allowed = fn(array $p): bool => vamsysInboxAllowed($p, 10, 20, 30, 5);
check($allowed($staff), 'staff profile allowed');

$denied = [
    'wrong rank' => ['honorary_rank_id' => 6],
    'rank as string' => ['honorary_rank_id' => '5'],
    'no rank' => ['honorary_rank_id' => null],
    'other pilot' => ['id' => 11],
    'other user' => ['user_id' => 21],
    'other airline' => ['airline_id' => 31],
    'airline_ban true' => ['airline_ban' => true],
    'airline_ban 1' => ['airline_ban' => 1],
    'airline_ban 0' => ['airline_ban' => 0],
    'airline_ban null' => ['airline_ban' => null],
    'platform_ban true' => ['platform_ban' => true],
    'platform_ban 0' => ['platform_ban' => 0],
    'permanent_remove true' => ['permanent_remove' => true],
    'frozen' => ['frozen_date' => '2026-01-01 00:00:00'],
    'deleted' => ['deleted_at' => '2026-01-01 00:00:00'],
];
foreach ($denied as $what => $override) {
    check(!$allowed(array_replace($staff, $override)), "staff gate denies $what");
}
foreach (['airline_ban', 'platform_ban', 'permanent_remove', 'frozen_date', 'deleted_at'] as $key) {
    $p = $staff;
    unset($p[$key]);
    check(!$allowed($p), "staff gate denies missing $key");
}

echo "ok\n";
