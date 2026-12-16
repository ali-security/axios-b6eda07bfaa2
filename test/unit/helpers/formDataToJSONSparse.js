import assert from 'assert';
import formDataToJSON from '../../../lib/helpers/formDataToJSON.js';

function convertFields(entries) {
  var fields = Object.create({
    append: function () {},
    toString: function () {
      return '[object FormData]';
    },
    entries: function () {
      return entries[Symbol.iterator]();
    }
  });
  fields[Symbol.iterator] = fields.entries;
  return formDataToJSON(fields);
}

describe('helpers::formDataToJSON sparse indexes', function () {
  it('does not build a huge sparse array from a large numeric index', function () {
    var result = convertFields([['a[4294967294]', 'x']]);

    assert.ok(!Array.isArray(result.a));
    assert.deepStrictEqual(JSON.parse(JSON.stringify(result)), {a: {4294967294: 'x'}});
    assert.ok(JSON.stringify(result).length < 64);
  });

  it('retains mixed indexes even when key count equals array length', function () {
    var result = convertFields([
      ['items[1]', 'second'],
      ['items[01]', 'named']
    ]);

    assert.deepStrictEqual(JSON.parse(JSON.stringify(result)), {items: {1: 'second', '01': 'named'}});
  });

  it('retains dense indexes together with non-index properties', function () {
    var result = convertFields([
      ['items[0]', 'first'],
      ['items[01]', 'named']
    ]);

    assert.deepStrictEqual(JSON.parse(JSON.stringify(result)), {
      items: {0: 'first', '01': 'named'}
    });
  });

  it('normalizes non-index properties before appending a repeated field', function () {
    var result = convertFields([
      ['items[01]', 'named'],
      ['items', 'next']
    ]);

    assert.deepStrictEqual(JSON.parse(JSON.stringify(result)), {
      items: [{'01': 'named'}, 'next']
    });
  });

  it('keeps canonical dense indexes as arrays', function () {
    var result = convertFields([
      ['items[1]', 'second'],
      ['items[0]', 'first']
    ]);

    assert.deepStrictEqual(result, {items: ['first', 'second']});
  });
});
