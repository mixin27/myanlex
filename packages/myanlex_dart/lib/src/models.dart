typedef Json = Map<String, Object?>;

Json object(Object? value) => Map<String, Object?>.from(value as Map);
List<T> objects<T>(Json json, String key, T Function(Json) parse) =>
    List.unmodifiable((json[key] as List).map((value) => parse(object(value))));

/// Immutable text span using Unicode code-point offsets, not UTF-16 indexes.
class TextSegment {
  final int start, end;
  final String text, kind;
  TextSegment.fromJson(Json json)
    : start = json['start'] as int,
      end = json['end'] as int,
      text = json['text'] as String,
      kind = json['kind'] as String;
}

final class TextToken extends TextSegment {
  final String script;
  TextToken.fromJson(super.json)
    : script = json['script'] as String,
      super.fromJson();
}

final class NormalizationResult {
  final String input, output, profile;
  final bool changed;
  NormalizationResult.fromJson(Json json)
    : input = json['input'] as String,
      output = json['output'] as String,
      profile = json['profile'] as String,
      changed = json['changed'] as bool;
}

final class ConversionResult {
  final String input, output, profile, from, to;
  final bool changed;
  ConversionResult.fromJson(Json json)
    : input = json['input'] as String,
      output = json['output'] as String,
      profile = json['profile'] as String,
      from = json['from'] as String,
      to = json['to'] as String,
      changed = json['changed'] as bool;
}

final class SyllabificationResult {
  final String input, profile;
  final List<TextSegment> segments;
  SyllabificationResult.fromJson(Json json)
    : input = json['input'] as String,
      profile = json['profile'] as String,
      segments = objects(json, 'segments', TextSegment.fromJson);
}

final class EncodingSegment {
  final int start, end;
  final String text, encoding;
  final double? zawgyiProbability;
  EncodingSegment.fromJson(Json json)
    : start = json['start'] as int,
      end = json['end'] as int,
      text = json['text'] as String,
      encoding = json['encoding'] as String,
      zawgyiProbability = (json['zawgyiProbability'] as num?)?.toDouble();
}

final class DetectionResult {
  final String input, profile, encoding;
  final double? confidence;
  final List<EncodingSegment> segments;
  DetectionResult.fromJson(Json json)
    : input = json['input'] as String,
      profile = json['profile'] as String,
      encoding = json['encoding'] as String,
      confidence = (json['confidence'] as num?)?.toDouble(),
      segments = objects(json, 'segments', EncodingSegment.fromJson);
}

final class OrthographyDiagnostic {
  final int start, end;
  final String code, severity, message;
  OrthographyDiagnostic.fromJson(Json json)
    : start = json['start'] as int,
      end = json['end'] as int,
      code = json['code'] as String,
      severity = json['severity'] as String,
      message = json['message'] as String;
}

final class OrthographyResult {
  final String input, profile;
  final bool valid;
  final List<OrthographyDiagnostic> diagnostics;
  OrthographyResult.fromJson(Json json)
    : input = json['input'] as String,
      profile = json['profile'] as String,
      valid = json['valid'] as bool,
      diagnostics = objects(
        json,
        'diagnostics',
        OrthographyDiagnostic.fromJson,
      );
}

final class TransliterationSegment {
  final int start, end;
  final String kind, input, output;
  TransliterationSegment.fromJson(Json json)
    : start = json['start'] as int,
      end = json['end'] as int,
      kind = json['kind'] as String,
      input = json['input'] as String,
      output = json['output'] as String;
}

final class TransliterationResult {
  final String input, output, scheme, profile;
  final bool complete;
  final List<TransliterationSegment> segments;
  TransliterationResult.fromJson(Json json)
    : input = json['input'] as String,
      output = json['output'] as String,
      scheme = json['scheme'] as String,
      profile = json['profile'] as String,
      complete = json['complete'] as bool,
      segments = objects(json, 'segments', TransliterationSegment.fromJson);
}

final class TokenizationResult {
  final String input, profile;
  final bool mixedScript;
  final List<String> scripts;
  final List<TextToken> tokens;
  TokenizationResult.fromJson(Json json)
    : input = json['input'] as String,
      profile = json['profile'] as String,
      mixedScript = json['mixedScript'] as bool,
      scripts = List.unmodifiable((json['scripts'] as List).cast<String>()),
      tokens = objects(json, 'tokens', TextToken.fromJson);
}

/// A Burmese word, an unknown syllable, or a token passed through.
final class WordSegment extends TextSegment {
  /// Burmese syllables in a word or unknown word; 0 otherwise.
  final int syllables;
  WordSegment.fromJson(super.json)
    : syllables = json['syllables'] as int,
      super.fromJson();
}

final class WordSegmentationResult {
  final String input, profile;
  final List<WordSegment> words;
  WordSegmentationResult.fromJson(Json json)
    : input = json['input'] as String,
      profile = json['profile'] as String,
      words = objects(json, 'words', WordSegment.fromJson);
}

/// One search key term: its original characters and span, kind and keys.
final class SearchKeyTerm extends TextSegment {
  final String key;

  /// The romanized key; null when not requested or not available.
  final String? romanized;
  SearchKeyTerm.fromJson(super.json)
    : key = json['key'] as String,
      romanized = json['romanized'] as String?,
      super.fromJson();
}

/// Search keys (profile `burmese-search-keys-v1`); spans point into [text].
final class SearchKeyResult {
  final String input, profile, text, from, unit, key;
  final String? romanized;
  final List<SearchKeyTerm> terms;
  SearchKeyResult.fromJson(Json json)
    : input = json['input'] as String,
      profile = json['profile'] as String,
      text = json['text'] as String,
      from = json['from'] as String,
      unit = json['unit'] as String,
      key = json['key'] as String,
      romanized = json['romanized'] as String?,
      terms = objects(json, 'terms', SearchKeyTerm.fromJson);
}

/// A number written in Burmese (profile `burmese-numbers-v1`).
final class NumberFormatResult {
  final String value, style, profile, output;
  NumberFormatResult.fromJson(Json json)
    : value = json['value'] as String,
      style = json['style'] as String,
      profile = json['profile'] as String,
      output = json['output'] as String;
}

/// A Burmese number read; [value] and [form] are null when it is not one.
final class NumberParseResult {
  final String input, profile;
  final String? value, form;
  NumberParseResult.fromJson(Json json)
    : input = json['input'] as String,
      profile = json['profile'] as String,
      value = json['value'] as String?,
      form = json['form'] as String?;
}

/// A date written in Burmese (profile `burmese-gregorian-dates-v1`).
final class DateFormatResult {
  final String date, style, profile, output;
  DateFormatResult.fromJson(Json json)
    : date = json['date'] as String,
      style = json['style'] as String,
      profile = json['profile'] as String,
      output = json['output'] as String;
}

/// A Burmese date read; [value] is an ISO date, or null when it is not one.
final class DateParseResult {
  final String input, profile;
  final String? value;
  DateParseResult.fromJson(Json json)
    : input = json['input'] as String,
      profile = json['profile'] as String,
      value = json['value'] as String?;
}

final class HealthResult {
  final String status, version;
  HealthResult.fromJson(Json json)
    : status = json['status'] as String,
      version = json['version'] as String;
}

final class BatchItem {
  final String id, text;
  const BatchItem({required this.id, required this.text});
  Json toJson() => {'id': id, 'text': text};
}

/// A conversion batch item: its own direction and optional source check.
final class BatchConvertItem {
  final String id, text, from, to;
  final bool? validateSource;
  const BatchConvertItem({
    required this.id,
    required this.text,
    required this.from,
    required this.to,
    this.validateSource,
  });
  Json toJson() => {
    'id': id,
    'text': text,
    'from': from,
    'to': to,
    'validateSource': ?validateSource,
  };
}

sealed class BatchItemResult<T> {
  final String id;
  const BatchItemResult(this.id);
}

final class BatchSuccess<T> extends BatchItemResult<T> {
  final T result;
  const BatchSuccess(super.id, this.result);
}

final class BatchFailure<T> extends BatchItemResult<T> {
  final String code, message;
  const BatchFailure(super.id, this.code, this.message);
}

final class BatchResult<T> {
  final List<BatchItemResult<T>> results;
  BatchResult.fromJson(Json json, T Function(Json) parse)
    : results = objects(json, 'results', (item) {
        final id = item['id'] as String;
        if (item['success'] == true) {
          return BatchSuccess(id, parse(object(item['result'])));
        }
        if (item['success'] != false) {
          throw const FormatException('Invalid batch result');
        }
        final error = object(item['error']);
        return BatchFailure<T>(
          id,
          error['code'] as String,
          error['message'] as String,
        );
      });
}
