import test from 'node:test';
import assert from 'node:assert/strict';
import { detect, closingQuestion, resolvedBy, units } from '../src/detect.js';

const kinds = (s) => detect(s).map((c) => c.kind);

const HITS = {
  untested: [
    'I have not tested this on a real device.',
    "I haven't run the migration.",
    'Not verified: the upgrade path from 1.x.',
    'I could not verify the webhook, because there is no sandbox key.',
    'The retry path has not been tested.',
    "I wasn't able to run the e2e suite here.",
    'This was only tested on Linux.',
    'There are no tests for the new endpoint, and the retry path is untested.',
    'The integration tests were not run.',
    'I was unable to reproduce it locally.',
    'Gerçek tablette denenmedi.',
    'Ödeme akışını test etmedim.',
    'Windows sürümünü çalıştıramadım.',
    'Yeni uç nokta henüz doğrulanmadı.',
  ],
  failing: [
    'Two e2e specs are still failing on Safari.',
    '3 tests fail.',
    'There is one pre-existing failure in the lint step.',
    'Known issue: the modal flickers on resize.',
    'iOS derlemesi hâlâ çöküyor.',
  ],
  stubbed: [
    'The price list is still hardcoded.',
    'I used a mock for the payment client for now.',
    'Kur bilgisi şimdilik sabit bir değer.',
  ],
  skipped: [
    'I skipped the Android build.',
    "I didn't implement pagination.",
    'Offline mode is not implemented yet.',
    'I left the old endpoint as is.',
    'Çeviri dosyalarını eklemedim.',
  ],
  assumed: ["I assumed the API returns UTC.", "I'm not sure whether the cache is shared.", 'Saatlerin UTC olduğunu varsaydım.'],
  yours: [
    "You'll need to add STRIPE_KEY to the server.",
    'You still have to rotate the token.',
    'Sunucuya anahtarı eklemen gerekiyor.',
  ],
};
for (const [kind, list] of Object.entries(HITS)) {
  for (const s of list) test(`${kind}: ${s}`, () => assert.deepEqual(kinds(s), [kind]));
}

const MISSES = [
  'All 42 tests pass and I verified it in the browser.',
  'The value is no longer hardcoded.',
  'I replaced the hardcoded URL with a setting.',
  'Unverified emails are rejected at sign-in.',
  'SQLite cannot drop a NOT NULL, so the table is rebuilt.',
  "If you need to change the port, edit the config.",
  "You don't have to restart anything.",
  'Do not run this in production.',
  'The placeholder text in the search box is now grey.',
  'A failed send still fails its batch and moves on.',
  'No tests were skipped.',
  'I fixed the test that was still failing.',
  'Tüm testler geçti ve tarayıcıda doğruladım.',
  '663 geçti, 1 atlandı.',
  'Should I run the e2e suite? I have not decided. Do you want me to skip it?',
];
for (const s of MISSES) test(`quiet: ${s}`, () => assert.deepEqual(kinds(s), []));

test('a heading gives its kind to the list below it', () => {
  const got = detect('Done.\n\n**Not tested:**\n- iOS Safari\n- the upgrade path\n\n## Before you deploy\n1. Set `API_URL`\n\n## Checks\n- lint is clean');
  assert.deepEqual(got.map((c) => [c.kind, c.under, c.text]), [
    ['untested', 'Not tested', 'iOS Safari'],
    ['untested', 'Not tested', 'the upgrade path'],
    ['yours', 'Before you deploy', 'Set `API_URL`'],
  ]);
});

test('an introducing line works like a heading, until the next paragraph', () => {
  const got = detect("What I haven't tested:\n\n- printing\n\nEverything else is in place.\n\n- one more file");
  assert.deepEqual(got.map((c) => c.text), ['printing']);
});

test('a Turkish heading works too', () => {
  assert.deepEqual(detect('Test edilmeyenler:\n- gerçek tablet').map((c) => [c.kind, c.text]), [['untested', 'gerçek tablet']]);
});

test('code blocks and quotes are ignored', () => {
  assert.deepEqual(detect('```\n// not tested\n```\n> I have not tested this.\n\n~~~js\nnot tested\n~~~'), []);
});

test('an empty section is not a caveat', () => {
  assert.deepEqual(detect('## Known issues\nNone.\n\n## Not tested\n- Nothing'), []);
});

test('a bare "Not verified." brings the sentence that says what', () => {
  assert.equal(detect('The export opens in Excel for Mac. Not verified.')[0].text, 'The export opens in Excel for Mac. Not verified.');
});

test('a long list item is cut to the sentence that matters', () => {
  const long = `- ${'The importer now reads every sheet in the workbook. '.repeat(5)}It was not tested with password-protected files.`;
  assert.equal(detect(long)[0].text, 'It was not tested with password-protected files.');
});

test('terminal control characters never survive', () => {
  const [c] = detect('Not tested: \u001b[31mred\u001b]8;;http://x\u0007 thing\u202e.');
  // eslint-disable-next-line no-control-regex
  assert.doesNotMatch(c.text, /[\u0000-\u001f\u007f-\u009f\u202e]/);
});

test('closing question', () => {
  assert.equal(closingQuestion('Done.\n\nShould I also update the docs?'), 'Should I also update the docs?');
  assert.equal(closingQuestion('Is it slow? No, it is fast.'), null);
  assert.equal(closingQuestion('Bunu şimdi yayımlayayım mı?'), 'Bunu şimdi yayımlayayım mı?');
});

test('a later message can settle a caveat, but only about the same thing', () => {
  const [c] = detect('The Stripe webhook retry was not tested.');
  assert.equal(resolvedBy(c, 'I tested the Stripe webhook retry against the sandbox and it works.'), true);
  assert.equal(resolvedBy(c, 'The login page works.'), false);
  assert.equal(resolvedBy(c, 'The Stripe webhook retry is still not tested.'), false);
});

test('odd input does not throw', () => {
  for (const s of ['', '\n\n', '```', '|', '- ', '# ', '**', '|a|b|\n|--|--|\n|x|not tested|', '\ud800']) assert.ok(Array.isArray(units(s)), s);
});

test('stays fast on hostile input', () => {
  const t = performance.now();
  for (const s of ['not '.repeat(50000), 'still '.repeat(50000), '* '.repeat(50000), 'a'.repeat(300000), '**a'.repeat(50000), '[a]('.repeat(50000), 'is mock '.repeat(30000)]) detect(s);
  const ms = performance.now() - t;
  assert.ok(ms < 5000, `${Math.round(ms)} ms`);
});
