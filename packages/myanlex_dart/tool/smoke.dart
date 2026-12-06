import 'dart:io';

import 'package:myanlex_dart/myanlex_dart.dart';

void check(bool condition, String message) {
  if (!condition) throw StateError(message);
}

Future<void> main() async {
  final client = MyanLex(
    apiKey: Platform.environment['MYANLEX_SMOKE_KEY']!,
    baseUrl: Platform.environment['MYANLEX_SMOKE_URL']!,
  );
  try {
    check((await client.health()).status == 'ok', 'health');
    check(
      (await client.detect(text: 'မြန်မာ')).profile == 'zawgyi-unicode-v1',
      'detect',
    );
    check((await client.normalize(text: 'က😀')).output == 'က😀', 'normalize');
    check(
      (await client.convert(
            text: 'က',
            from: 'unicode',
            to: 'unicode',
          )).output ==
          'က',
      'convert',
    );
    check(
      (await client.syllabify(text: 'က😀')).segments.last.end == 2,
      'code points',
    );
    check((await client.validateOrthography(text: 'က')).valid, 'orthography');
    check(
      (await client.transliterate(text: 'က', scheme: 'ala-lc-2011')).complete,
      'transliterate',
    );
    check(
      (await client.tokenize(text: 'က😀')).tokens.last.end == 2,
      'tokenize',
    );
    check(
      (await client.segment(text: 'ကျောင်းသွားသည်')).words
              .map((word) => word.text)
              .join(' ') ==
          'ကျောင်း သွား သည်',
      'segment',
    );
    check(
      (await client.formatNumber(value: '12345', style: 'digits')).output ==
          '၁၂,၃၄၅',
      'format number',
    );
    check(
      (await client.parseNumber(text: 'ဆယ့်ငါး')).value == '15',
      'parse number',
    );
    check(
      (await client.formatDate(date: '2026-12-04', style: 'long')).output ==
          '၂၀၂၆ ဒီဇင်ဘာ ၄',
      'format date',
    );
    check(
      (await client.parseDate(text: '၄/၁၂/၂၆')).value == null,
      'parse date',
    );
    check(
      (await client.searchKey(
            text: 'ရန်ကုန်',
            unit: 'word',
            romanize: true,
          )).romanized ==
          'yangon',
      'search key',
    );
    final batch = await client.batchSyllabify(
      items: [
        BatchItem(id: 'ok', text: 'က'),
        BatchItem(id: 'bad', text: '\ud800'),
      ],
    );
    check(
      batch.results[0] is BatchSuccess && batch.results[1] is BatchFailure,
      'batch failures',
    );
    check(
      (await client.batchTransliterate(
            items: [BatchItem(id: 'a', text: 'က')],
            scheme: 'ala-lc-2011',
          )).results.single
          is BatchSuccess,
      'batch transliterate',
    );
    check(
      (await client.batchConvert(
            items: [
              BatchConvertItem(
                id: 'a',
                text: 'ျမန္မာ',
                from: 'zawgyi',
                to: 'unicode',
              ),
            ],
          )).results.single
          is BatchSuccess<ConversionResult>,
      'batch convert',
    );
    check(
      (await client.batchSegment(
            items: [BatchItem(id: 'a', text: 'ကျောင်းသွားသည်')],
          )).results.single
          is BatchSuccess<WordSegmentationResult>,
      'batch segment',
    );
    try {
      await client.convert(text: 'က', from: 'invalid', to: 'unicode');
      throw StateError('Missing validation');
    } on MyanLexApiException catch (error) {
      check(error.status == 400, 'validation status');
    }
    try {
      await client.normalize(text: 'က');
      throw StateError('Missing limit');
    } on MyanLexApiException catch (error) {
      check(
        error.status == 429 &&
            error.code == 'rate_limited' &&
            error.retryAfterSeconds! > 0,
        'limit status',
      );
    }
    stdout.writeln(
      'Dart SDK smoke test passed against seventeen NestJS language, number, date, search key and batch routes.',
    );
  } finally {
    client.close();
  }
}
