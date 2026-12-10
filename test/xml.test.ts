import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { XML } from '../src/xml.ts';

/** Golden expectations captured from the former Python worker (lxml); the port must match. */
const toJson = (data: unknown) => XML.toJson(data) as string;
const query = (data: unknown, expression: string) => XML.query(data, expression) as unknown;
const fromJson = (data: unknown) => XML.fromJson(data) as string;

test('XML.toJson: attributes, repeated children, empty elements', () => {
  assert.equal(
    toJson('<r id="1"><a>x</a><a>y</a><b/></r>'),
    '{"r": {"@id": "1", "a": ["x", "y"], "b": null}}',
  );
  assert.equal(toJson('<r a="1" b="2"/>'), '{"r": {"@a": "1", "@b": "2"}}');
  assert.equal(toJson('<r/>'), '{"r": null}');
  assert.equal(toJson('<r><a><b>1</b></a></r>'), '{"r": {"a": {"b": "1"}}}');
});

test('XML.toJson: text is the stripped leading run only, #text comes last', () => {
  assert.equal(toJson('<r>  hello <a>x</a></r>'), '{"r": {"a": "x", "#text": "hello"}}');
  assert.equal(toJson('<r>hello<a>x</a>world</r>'), '{"r": {"a": "x", "#text": "hello"}}');
  assert.equal(toJson('<r>  hi  </r>'), '{"r": "hi"}');
  assert.equal(toJson('<r>   </r>'), '{"r": null}');
  assert.equal(toJson('<r id="1">hello</r>'), '{"r": {"@id": "1", "#text": "hello"}}');
});

test('XML.toJson: unicode stays raw, CDATA reads as text, comments and PIs vanish', () => {
  assert.equal(toJson('<r>café ☕</r>'), '{"r": "café ☕"}');
  assert.equal(toJson('<r><![CDATA[a<b]]></r>'), '{"r": "a<b"}');
  assert.equal(toJson('<r><!--c--><?pi x?><a>1</a></r>'), '{"r": {"a": "1"}}');
  assert.equal(
    toJson('<?xml-stylesheet?><!--c--><r><a>1</a></r><!--after-->'),
    '{"r": {"a": "1"}}',
  );
  assert.equal(toJson('<r>lead<!--c-->mid</r>'), '{"r": "leadmid"}');
});

test('XML.toJson: namespaces use Clark notation', () => {
  assert.equal(toJson('<r xmlns:x="urn:a"><x:a>1</x:a></r>'), '{"r": {"{urn:a}a": "1"}}');
  assert.equal(toJson('<r xmlns:x="urn:a" x:id="1"/>'), '{"r": {"@{urn:a}id": "1"}}');
  assert.equal(
    toJson('<x:r xmlns:x="urn:a"><x:a>1</x:a></x:r>'),
    '{"{urn:a}r": {"{urn:a}a": "1"}}',
  );
  assert.equal(
    toJson('<r xml:space="preserve">  x  </r>'),
    '{"r": {"@{http://www.w3.org/XML/1998/namespace}space": "preserve", "#text": "x"}}',
  );
});

test('XML.query: node sets, predicates and text values', () => {
  const xml = '<r id="1"><a>x</a><a>y</a><b/></r>';
  assert.equal(query(xml, '/missing'), null);
  assert.equal(query(xml, '/r/a[2]/text()'), 'y');
  assert.equal(query(xml, '/r/@id'), '1');
  assert.equal(query(xml, '/r/a'), '<a>x</a><a>y</a>');
  assert.equal(query(xml, '//a/../@id'), '1');
  assert.equal(query('<r>  spaced  </r>', '/r/text()'), '  spaced  ');
  assert.equal(query('<r>a<c/>d</r>', '/r/text()'), 'ad');
  assert.equal(query('<r>a<!--x-->b</r>', 'count(/r/text())'), '1');
  assert.equal(query('<r>a<!--x-->b<c/>d</r>', '/r/node()'), 'ab<c/>d');
});

test('XML.query: booleans, strings and %.15g numbers', () => {
  const xml = '<r id="1"><a>x</a><a>y</a><b/></r>';
  assert.equal(query(xml, 'count(/r/a) > 1'), 'true');
  assert.equal(query(xml, 'count(/r/a) > 5'), 'false');
  assert.equal(query(xml, "concat('a','b')"), 'ab');
  assert.equal(query(xml, 'string(/r/a[1])'), 'x');
  assert.equal(query('<r><a>x</a><a>y</a></r>', 'count(/r/a)'), '2');
  assert.equal(query(xml, '1 div 3'), '0.333333333333333');
  assert.equal(query(xml, '0.1'), '0.1');
  assert.equal(query(xml, '123456789.123456'), '123456789.123456');
  assert.equal(query(xml, '999999999999999.9'), '1e+15');
  assert.equal(query(xml, '10000000000000000'), '1e+16');
  assert.equal(query(xml, '0.00001'), '1e-05');
  assert.equal(query(xml, '0 div 0'), 'nan');
  assert.equal(query(xml, '1 div 0'), 'inf');
  assert.equal(query(xml, '-1 div 0'), '-inf');
});

test('XML.fromJson: objects, strings, attributes, #text and arrays', () => {
  assert.equal(
    fromJson({ r: { '@id': '1', a: ['x', 'y'], b: null } }),
    '<r id="1"><a>x</a><a>y</a><b/></r>',
  );
  assert.equal(
    fromJson('{"r":{"@id":"1","a":["x","y"],"b":null}}'),
    '<r id="1"><a>x</a><a>y</a><b/></r>',
  );
  assert.equal(fromJson({ r: { '#text': 'hello', a: 'x' } }), '<r>hello<a>x</a></r>');
  assert.equal(fromJson({ r: { a: ['<x&>', 'y'] } }), '<r><a>&lt;x&amp;&gt;</a><a>y</a></r>');
  assert.equal(fromJson({ r: { a: [1, 2] } }), '<r><a>1</a><a>2</a></r>');
  assert.equal(fromJson({ r: { a: { b: 'x' } } }), '<r><a><b>x</b></a></r>');
  assert.equal(fromJson({ r: { a: null } }), '<r><a/></r>');
  assert.equal(fromJson({ r: null }), '<r/>');
});

test('XML.fromJson: scalars follow Python str() and json.dumps()', () => {
  assert.equal(fromJson({ r: { '@id': true, '#text': false } }), '<r id="True">False</r>');
  assert.equal(fromJson({ r: { '@n': 1.5, '#text': 3.5 } }), '<r n="1.5">3.5</r>');
  assert.equal(fromJson({ r: { '#text': null } }), '<r>None</r>');
  assert.equal(fromJson({ r: 5 }), '<r>5</r>');
  assert.equal(fromJson({ r: true }), '<r>true</r>');
  assert.equal(fromJson({ r: '<tag>' }), '<r>&lt;tag&gt;</r>');
  assert.equal(fromJson({ r: 'é' }), '<r>é</r>');
  assert.equal(fromJson({ r: ['café', 2] }), '<r>["caf\\u00e9", 2]</r>');
});

test('XML.fromJson: exactly one root element is required', () => {
  for (const input of [[1, 2], '[]', { a: 1, b: 2 }, {}, 5, null]) {
    assert.throws(() => XML.fromJson(input), { message: 'XML requires exactly one root element.' });
  }
});

test('XML: DTD declarations are rejected without loading entities or network', () => {
  for (const xml of [
    '<!DOCTYPE r><r/>',
    '<!DOCTYPE r [<!ENTITY x "y">]><r>&x;</r>',
    '<!DOCTYPE r SYSTEM "http://example.com/x.dtd"><r/>',
  ]) {
    assert.throws(() => XML.toJson(xml), { message: 'DTD declarations are not supported.' });
  }
});

test('XML: malformed documents and expressions throw', () => {
  assert.throws(() => XML.toJson('<a/><b/>'));
  assert.throws(() => XML.toJson('<r>'));
  assert.throws(() => XML.toJson('not xml at all'));
  assert.throws(() => XML.query('<r/>', '/r/('));
  assert.throws(() => XML.query('<r xmlns:x="urn:a"><x:a>1</x:a></r>', '/r/x:a'));
});

test('XML: operations are synchronous and return the documented types', () => {
  const json = XML.toJson('<r><a>x</a></r>');
  assert.equal(typeof json, 'string');
  const xml = XML.fromJson(json);
  assert.equal(typeof xml, 'string');
  assert.equal(XML.query(xml, '/r/a/text()'), 'x');
  assert.equal(XML.query('<r><a>x</a></r>', '/r/a/text()'), 'x');
});
