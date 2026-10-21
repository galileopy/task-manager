(function(scope){
'use strict';

function F(arity, fun, wrapper) {
  wrapper.a = arity;
  wrapper.f = fun;
  return wrapper;
}

function F2(fun) {
  return F(2, fun, function(a) { return function(b) { return fun(a,b); }; })
}
function F3(fun) {
  return F(3, fun, function(a) {
    return function(b) { return function(c) { return fun(a, b, c); }; };
  });
}
function F4(fun) {
  return F(4, fun, function(a) { return function(b) { return function(c) {
    return function(d) { return fun(a, b, c, d); }; }; };
  });
}
function F5(fun) {
  return F(5, fun, function(a) { return function(b) { return function(c) {
    return function(d) { return function(e) { return fun(a, b, c, d, e); }; }; }; };
  });
}
function F6(fun) {
  return F(6, fun, function(a) { return function(b) { return function(c) {
    return function(d) { return function(e) { return function(f) {
    return fun(a, b, c, d, e, f); }; }; }; }; };
  });
}
function F7(fun) {
  return F(7, fun, function(a) { return function(b) { return function(c) {
    return function(d) { return function(e) { return function(f) {
    return function(g) { return fun(a, b, c, d, e, f, g); }; }; }; }; }; };
  });
}
function F8(fun) {
  return F(8, fun, function(a) { return function(b) { return function(c) {
    return function(d) { return function(e) { return function(f) {
    return function(g) { return function(h) {
    return fun(a, b, c, d, e, f, g, h); }; }; }; }; }; }; };
  });
}
function F9(fun) {
  return F(9, fun, function(a) { return function(b) { return function(c) {
    return function(d) { return function(e) { return function(f) {
    return function(g) { return function(h) { return function(i) {
    return fun(a, b, c, d, e, f, g, h, i); }; }; }; }; }; }; }; };
  });
}

function A2(fun, a, b) {
  return fun.a === 2 ? fun.f(a, b) : fun(a)(b);
}
function A3(fun, a, b, c) {
  return fun.a === 3 ? fun.f(a, b, c) : fun(a)(b)(c);
}
function A4(fun, a, b, c, d) {
  return fun.a === 4 ? fun.f(a, b, c, d) : fun(a)(b)(c)(d);
}
function A5(fun, a, b, c, d, e) {
  return fun.a === 5 ? fun.f(a, b, c, d, e) : fun(a)(b)(c)(d)(e);
}
function A6(fun, a, b, c, d, e, f) {
  return fun.a === 6 ? fun.f(a, b, c, d, e, f) : fun(a)(b)(c)(d)(e)(f);
}
function A7(fun, a, b, c, d, e, f, g) {
  return fun.a === 7 ? fun.f(a, b, c, d, e, f, g) : fun(a)(b)(c)(d)(e)(f)(g);
}
function A8(fun, a, b, c, d, e, f, g, h) {
  return fun.a === 8 ? fun.f(a, b, c, d, e, f, g, h) : fun(a)(b)(c)(d)(e)(f)(g)(h);
}
function A9(fun, a, b, c, d, e, f, g, h, i) {
  return fun.a === 9 ? fun.f(a, b, c, d, e, f, g, h, i) : fun(a)(b)(c)(d)(e)(f)(g)(h)(i);
}




// EQUALITY

function _Utils_eq(x, y)
{
	for (
		var pair, stack = [], isEqual = _Utils_eqHelp(x, y, 0, stack);
		isEqual && (pair = stack.pop());
		isEqual = _Utils_eqHelp(pair.a, pair.b, 0, stack)
		)
	{}

	return isEqual;
}

function _Utils_eqHelp(x, y, depth, stack)
{
	if (x === y)
	{
		return true;
	}

	if (typeof x !== 'object' || x === null || y === null)
	{
		typeof x === 'function' && _Debug_crash(5);
		return false;
	}

	if (depth > 100)
	{
		stack.push(_Utils_Tuple2(x,y));
		return true;
	}

	/**_UNUSED/
	if (x.$ === 'Set_elm_builtin')
	{
		x = $elm$core$Set$toList(x);
		y = $elm$core$Set$toList(y);
	}
	if (x.$ === 'RBNode_elm_builtin' || x.$ === 'RBEmpty_elm_builtin')
	{
		x = $elm$core$Dict$toList(x);
		y = $elm$core$Dict$toList(y);
	}
	//*/

	/**/
	if (x.$ < 0)
	{
		x = $elm$core$Dict$toList(x);
		y = $elm$core$Dict$toList(y);
	}
	//*/

	for (var key in x)
	{
		if (!_Utils_eqHelp(x[key], y[key], depth + 1, stack))
		{
			return false;
		}
	}
	return true;
}

var _Utils_equal = F2(_Utils_eq);
var _Utils_notEqual = F2(function(a, b) { return !_Utils_eq(a,b); });



// COMPARISONS

// Code in Generate/JavaScript.hs, Basics.js, and List.js depends on
// the particular integer values assigned to LT, EQ, and GT.

function _Utils_cmp(x, y, ord)
{
	if (typeof x !== 'object')
	{
		return x === y ? /*EQ*/ 0 : x < y ? /*LT*/ -1 : /*GT*/ 1;
	}

	/**_UNUSED/
	if (x instanceof String)
	{
		var a = x.valueOf();
		var b = y.valueOf();
		return a === b ? 0 : a < b ? -1 : 1;
	}
	//*/

	/**/
	if (typeof x.$ === 'undefined')
	//*/
	/**_UNUSED/
	if (x.$[0] === '#')
	//*/
	{
		return (ord = _Utils_cmp(x.a, y.a))
			? ord
			: (ord = _Utils_cmp(x.b, y.b))
				? ord
				: _Utils_cmp(x.c, y.c);
	}

	// traverse conses until end of a list or a mismatch
	for (; x.b && y.b && !(ord = _Utils_cmp(x.a, y.a)); x = x.b, y = y.b) {} // WHILE_CONSES
	return ord || (x.b ? /*GT*/ 1 : y.b ? /*LT*/ -1 : /*EQ*/ 0);
}

var _Utils_lt = F2(function(a, b) { return _Utils_cmp(a, b) < 0; });
var _Utils_le = F2(function(a, b) { return _Utils_cmp(a, b) < 1; });
var _Utils_gt = F2(function(a, b) { return _Utils_cmp(a, b) > 0; });
var _Utils_ge = F2(function(a, b) { return _Utils_cmp(a, b) >= 0; });

var _Utils_compare = F2(function(x, y)
{
	var n = _Utils_cmp(x, y);
	return n < 0 ? $elm$core$Basics$LT : n ? $elm$core$Basics$GT : $elm$core$Basics$EQ;
});


// COMMON VALUES

var _Utils_Tuple0 = 0;
var _Utils_Tuple0_UNUSED = { $: '#0' };

function _Utils_Tuple2(a, b) { return { a: a, b: b }; }
function _Utils_Tuple2_UNUSED(a, b) { return { $: '#2', a: a, b: b }; }

function _Utils_Tuple3(a, b, c) { return { a: a, b: b, c: c }; }
function _Utils_Tuple3_UNUSED(a, b, c) { return { $: '#3', a: a, b: b, c: c }; }

function _Utils_chr(c) { return c; }
function _Utils_chr_UNUSED(c) { return new String(c); }


// RECORDS

function _Utils_update(oldRecord, updatedFields)
{
	var newRecord = {};

	for (var key in oldRecord)
	{
		newRecord[key] = oldRecord[key];
	}

	for (var key in updatedFields)
	{
		newRecord[key] = updatedFields[key];
	}

	return newRecord;
}


// APPEND

var _Utils_append = F2(_Utils_ap);

function _Utils_ap(xs, ys)
{
	// append Strings
	if (typeof xs === 'string')
	{
		return xs + ys;
	}

	// append Lists
	if (!xs.b)
	{
		return ys;
	}
	var root = _List_Cons(xs.a, ys);
	xs = xs.b
	for (var curr = root; xs.b; xs = xs.b) // WHILE_CONS
	{
		curr = curr.b = _List_Cons(xs.a, ys);
	}
	return root;
}



var _List_Nil = { $: 0 };
var _List_Nil_UNUSED = { $: '[]' };

function _List_Cons(hd, tl) { return { $: 1, a: hd, b: tl }; }
function _List_Cons_UNUSED(hd, tl) { return { $: '::', a: hd, b: tl }; }


var _List_cons = F2(_List_Cons);

function _List_fromArray(arr)
{
	var out = _List_Nil;
	for (var i = arr.length; i--; )
	{
		out = _List_Cons(arr[i], out);
	}
	return out;
}

function _List_toArray(xs)
{
	for (var out = []; xs.b; xs = xs.b) // WHILE_CONS
	{
		out.push(xs.a);
	}
	return out;
}

var _List_map2 = F3(function(f, xs, ys)
{
	for (var arr = []; xs.b && ys.b; xs = xs.b, ys = ys.b) // WHILE_CONSES
	{
		arr.push(A2(f, xs.a, ys.a));
	}
	return _List_fromArray(arr);
});

var _List_map3 = F4(function(f, xs, ys, zs)
{
	for (var arr = []; xs.b && ys.b && zs.b; xs = xs.b, ys = ys.b, zs = zs.b) // WHILE_CONSES
	{
		arr.push(A3(f, xs.a, ys.a, zs.a));
	}
	return _List_fromArray(arr);
});

var _List_map4 = F5(function(f, ws, xs, ys, zs)
{
	for (var arr = []; ws.b && xs.b && ys.b && zs.b; ws = ws.b, xs = xs.b, ys = ys.b, zs = zs.b) // WHILE_CONSES
	{
		arr.push(A4(f, ws.a, xs.a, ys.a, zs.a));
	}
	return _List_fromArray(arr);
});

var _List_map5 = F6(function(f, vs, ws, xs, ys, zs)
{
	for (var arr = []; vs.b && ws.b && xs.b && ys.b && zs.b; vs = vs.b, ws = ws.b, xs = xs.b, ys = ys.b, zs = zs.b) // WHILE_CONSES
	{
		arr.push(A5(f, vs.a, ws.a, xs.a, ys.a, zs.a));
	}
	return _List_fromArray(arr);
});

var _List_sortBy = F2(function(f, xs)
{
	return _List_fromArray(_List_toArray(xs).sort(function(a, b) {
		return _Utils_cmp(f(a), f(b));
	}));
});

var _List_sortWith = F2(function(f, xs)
{
	return _List_fromArray(_List_toArray(xs).sort(function(a, b) {
		var ord = A2(f, a, b);
		return ord === $elm$core$Basics$EQ ? 0 : ord === $elm$core$Basics$LT ? -1 : 1;
	}));
});



var _JsArray_empty = [];

function _JsArray_singleton(value)
{
    return [value];
}

function _JsArray_length(array)
{
    return array.length;
}

var _JsArray_initialize = F3(function(size, offset, func)
{
    var result = new Array(size);

    for (var i = 0; i < size; i++)
    {
        result[i] = func(offset + i);
    }

    return result;
});

var _JsArray_initializeFromList = F2(function (max, ls)
{
    var result = new Array(max);

    for (var i = 0; i < max && ls.b; i++)
    {
        result[i] = ls.a;
        ls = ls.b;
    }

    result.length = i;
    return _Utils_Tuple2(result, ls);
});

var _JsArray_unsafeGet = F2(function(index, array)
{
    return array[index];
});

var _JsArray_unsafeSet = F3(function(index, value, array)
{
    var length = array.length;
    var result = new Array(length);

    for (var i = 0; i < length; i++)
    {
        result[i] = array[i];
    }

    result[index] = value;
    return result;
});

var _JsArray_push = F2(function(value, array)
{
    var length = array.length;
    var result = new Array(length + 1);

    for (var i = 0; i < length; i++)
    {
        result[i] = array[i];
    }

    result[length] = value;
    return result;
});

var _JsArray_foldl = F3(function(func, acc, array)
{
    var length = array.length;

    for (var i = 0; i < length; i++)
    {
        acc = A2(func, array[i], acc);
    }

    return acc;
});

var _JsArray_foldr = F3(function(func, acc, array)
{
    for (var i = array.length - 1; i >= 0; i--)
    {
        acc = A2(func, array[i], acc);
    }

    return acc;
});

var _JsArray_map = F2(function(func, array)
{
    var length = array.length;
    var result = new Array(length);

    for (var i = 0; i < length; i++)
    {
        result[i] = func(array[i]);
    }

    return result;
});

var _JsArray_indexedMap = F3(function(func, offset, array)
{
    var length = array.length;
    var result = new Array(length);

    for (var i = 0; i < length; i++)
    {
        result[i] = A2(func, offset + i, array[i]);
    }

    return result;
});

var _JsArray_slice = F3(function(from, to, array)
{
    return array.slice(from, to);
});

var _JsArray_appendN = F3(function(n, dest, source)
{
    var destLen = dest.length;
    var itemsToCopy = n - destLen;

    if (itemsToCopy > source.length)
    {
        itemsToCopy = source.length;
    }

    var size = destLen + itemsToCopy;
    var result = new Array(size);

    for (var i = 0; i < destLen; i++)
    {
        result[i] = dest[i];
    }

    for (var i = 0; i < itemsToCopy; i++)
    {
        result[i + destLen] = source[i];
    }

    return result;
});



// LOG

var _Debug_log = F2(function(tag, value)
{
	return value;
});

var _Debug_log_UNUSED = F2(function(tag, value)
{
	console.log(tag + ': ' + _Debug_toString(value));
	return value;
});


// TODOS

function _Debug_todo(moduleName, region)
{
	return function(message) {
		_Debug_crash(8, moduleName, region, message);
	};
}

function _Debug_todoCase(moduleName, region, value)
{
	return function(message) {
		_Debug_crash(9, moduleName, region, value, message);
	};
}


// TO STRING

function _Debug_toString(value)
{
	return '<internals>';
}

function _Debug_toString_UNUSED(value)
{
	return _Debug_toAnsiString(false, value);
}

function _Debug_toAnsiString(ansi, value)
{
	if (typeof value === 'function')
	{
		return _Debug_internalColor(ansi, '<function>');
	}

	if (typeof value === 'boolean')
	{
		return _Debug_ctorColor(ansi, value ? 'True' : 'False');
	}

	if (typeof value === 'number')
	{
		return _Debug_numberColor(ansi, value + '');
	}

	if (value instanceof String)
	{
		return _Debug_charColor(ansi, "'" + _Debug_addSlashes(value, true) + "'");
	}

	if (typeof value === 'string')
	{
		return _Debug_stringColor(ansi, '"' + _Debug_addSlashes(value, false) + '"');
	}

	if (typeof value === 'object' && '$' in value)
	{
		var tag = value.$;

		if (typeof tag === 'number')
		{
			return _Debug_internalColor(ansi, '<internals>');
		}

		if (tag[0] === '#')
		{
			var output = [];
			for (var k in value)
			{
				if (k === '$') continue;
				output.push(_Debug_toAnsiString(ansi, value[k]));
			}
			return '(' + output.join(',') + ')';
		}

		if (tag === 'Set_elm_builtin')
		{
			return _Debug_ctorColor(ansi, 'Set')
				+ _Debug_fadeColor(ansi, '.fromList') + ' '
				+ _Debug_toAnsiString(ansi, $elm$core$Set$toList(value));
		}

		if (tag === 'RBNode_elm_builtin' || tag === 'RBEmpty_elm_builtin')
		{
			return _Debug_ctorColor(ansi, 'Dict')
				+ _Debug_fadeColor(ansi, '.fromList') + ' '
				+ _Debug_toAnsiString(ansi, $elm$core$Dict$toList(value));
		}

		if (tag === 'Array_elm_builtin')
		{
			return _Debug_ctorColor(ansi, 'Array')
				+ _Debug_fadeColor(ansi, '.fromList') + ' '
				+ _Debug_toAnsiString(ansi, $elm$core$Array$toList(value));
		}

		if (tag === '::' || tag === '[]')
		{
			var output = '[';

			value.b && (output += _Debug_toAnsiString(ansi, value.a), value = value.b)

			for (; value.b; value = value.b) // WHILE_CONS
			{
				output += ',' + _Debug_toAnsiString(ansi, value.a);
			}
			return output + ']';
		}

		var output = '';
		for (var i in value)
		{
			if (i === '$') continue;
			var str = _Debug_toAnsiString(ansi, value[i]);
			var c0 = str[0];
			var parenless = c0 === '{' || c0 === '(' || c0 === '[' || c0 === '<' || c0 === '"' || str.indexOf(' ') < 0;
			output += ' ' + (parenless ? str : '(' + str + ')');
		}
		return _Debug_ctorColor(ansi, tag) + output;
	}

	if (typeof DataView === 'function' && value instanceof DataView)
	{
		return _Debug_stringColor(ansi, '<' + value.byteLength + ' bytes>');
	}

	if (typeof File !== 'undefined' && value instanceof File)
	{
		return _Debug_internalColor(ansi, '<' + value.name + '>');
	}

	if (typeof value === 'object')
	{
		var output = [];
		for (var key in value)
		{
			var field = key[0] === '_' ? key.slice(1) : key;
			output.push(_Debug_fadeColor(ansi, field) + ' = ' + _Debug_toAnsiString(ansi, value[key]));
		}
		if (output.length === 0)
		{
			return '{}';
		}
		return '{ ' + output.join(', ') + ' }';
	}

	return _Debug_internalColor(ansi, '<internals>');
}

function _Debug_addSlashes(str, isChar)
{
	var s = str
		.replace(/\\/g, '\\\\')
		.replace(/\n/g, '\\n')
		.replace(/\t/g, '\\t')
		.replace(/\r/g, '\\r')
		.replace(/\v/g, '\\v')
		.replace(/\0/g, '\\0');

	if (isChar)
	{
		return s.replace(/\'/g, '\\\'');
	}
	else
	{
		return s.replace(/\"/g, '\\"');
	}
}

function _Debug_ctorColor(ansi, string)
{
	return ansi ? '\x1b[96m' + string + '\x1b[0m' : string;
}

function _Debug_numberColor(ansi, string)
{
	return ansi ? '\x1b[95m' + string + '\x1b[0m' : string;
}

function _Debug_stringColor(ansi, string)
{
	return ansi ? '\x1b[93m' + string + '\x1b[0m' : string;
}

function _Debug_charColor(ansi, string)
{
	return ansi ? '\x1b[92m' + string + '\x1b[0m' : string;
}

function _Debug_fadeColor(ansi, string)
{
	return ansi ? '\x1b[37m' + string + '\x1b[0m' : string;
}

function _Debug_internalColor(ansi, string)
{
	return ansi ? '\x1b[36m' + string + '\x1b[0m' : string;
}

function _Debug_toHexDigit(n)
{
	return String.fromCharCode(n < 10 ? 48 + n : 55 + n);
}


// CRASH


function _Debug_crash(identifier)
{
	throw new Error('https://github.com/elm/core/blob/1.0.0/hints/' + identifier + '.md');
}


function _Debug_crash_UNUSED(identifier, fact1, fact2, fact3, fact4)
{
	switch(identifier)
	{
		case 0:
			throw new Error('What node should I take over? In JavaScript I need something like:\n\n    Elm.Main.init({\n        node: document.getElementById("elm-node")\n    })\n\nYou need to do this with any Browser.sandbox or Browser.element program.');

		case 1:
			throw new Error('Browser.application programs cannot handle URLs like this:\n\n    ' + document.location.href + '\n\nWhat is the root? The root of your file system? Try looking at this program with `elm reactor` or some other server.');

		case 2:
			var jsonErrorString = fact1;
			throw new Error('Problem with the flags given to your Elm program on initialization.\n\n' + jsonErrorString);

		case 3:
			var portName = fact1;
			throw new Error('There can only be one port named `' + portName + '`, but your program has multiple.');

		case 4:
			var portName = fact1;
			var problem = fact2;
			throw new Error('Trying to send an unexpected type of value through port `' + portName + '`:\n' + problem);

		case 5:
			throw new Error('Trying to use `(==)` on functions.\nThere is no way to know if functions are "the same" in the Elm sense.\nRead more about this at https://package.elm-lang.org/packages/elm/core/latest/Basics#== which describes why it is this way and what the better version will look like.');

		case 6:
			var moduleName = fact1;
			throw new Error('Your page is loading multiple Elm scripts with a module named ' + moduleName + '. Maybe a duplicate script is getting loaded accidentally? If not, rename one of them so I know which is which!');

		case 8:
			var moduleName = fact1;
			var region = fact2;
			var message = fact3;
			throw new Error('TODO in module `' + moduleName + '` ' + _Debug_regionToString(region) + '\n\n' + message);

		case 9:
			var moduleName = fact1;
			var region = fact2;
			var value = fact3;
			var message = fact4;
			throw new Error(
				'TODO in module `' + moduleName + '` from the `case` expression '
				+ _Debug_regionToString(region) + '\n\nIt received the following value:\n\n    '
				+ _Debug_toString(value).replace('\n', '\n    ')
				+ '\n\nBut the branch that handles it says:\n\n    ' + message.replace('\n', '\n    ')
			);

		case 10:
			throw new Error('Bug in https://github.com/elm/virtual-dom/issues');

		case 11:
			throw new Error('Cannot perform mod 0. Division by zero error.');
	}
}

function _Debug_regionToString(region)
{
	if (region.az.X === region.aK.X)
	{
		return 'on line ' + region.az.X;
	}
	return 'on lines ' + region.az.X + ' through ' + region.aK.X;
}



// MATH

var _Basics_add = F2(function(a, b) { return a + b; });
var _Basics_sub = F2(function(a, b) { return a - b; });
var _Basics_mul = F2(function(a, b) { return a * b; });
var _Basics_fdiv = F2(function(a, b) { return a / b; });
var _Basics_idiv = F2(function(a, b) { return (a / b) | 0; });
var _Basics_pow = F2(Math.pow);

var _Basics_remainderBy = F2(function(b, a) { return a % b; });

// https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/divmodnote-letter.pdf
var _Basics_modBy = F2(function(modulus, x)
{
	var answer = x % modulus;
	return modulus === 0
		? _Debug_crash(11)
		:
	((answer > 0 && modulus < 0) || (answer < 0 && modulus > 0))
		? answer + modulus
		: answer;
});


// TRIGONOMETRY

var _Basics_pi = Math.PI;
var _Basics_e = Math.E;
var _Basics_cos = Math.cos;
var _Basics_sin = Math.sin;
var _Basics_tan = Math.tan;
var _Basics_acos = Math.acos;
var _Basics_asin = Math.asin;
var _Basics_atan = Math.atan;
var _Basics_atan2 = F2(Math.atan2);


// MORE MATH

function _Basics_toFloat(x) { return x; }
function _Basics_truncate(n) { return n | 0; }
function _Basics_isInfinite(n) { return n === Infinity || n === -Infinity; }

var _Basics_ceiling = Math.ceil;
var _Basics_floor = Math.floor;
var _Basics_round = Math.round;
var _Basics_sqrt = Math.sqrt;
var _Basics_log = Math.log;
var _Basics_isNaN = isNaN;


// BOOLEANS

function _Basics_not(bool) { return !bool; }
var _Basics_and = F2(function(a, b) { return a && b; });
var _Basics_or  = F2(function(a, b) { return a || b; });
var _Basics_xor = F2(function(a, b) { return a !== b; });



var _String_cons = F2(function(chr, str)
{
	return chr + str;
});

function _String_uncons(string)
{
	var word = string.charCodeAt(0);
	return !isNaN(word)
		? $elm$core$Maybe$Just(
			0xD800 <= word && word <= 0xDBFF
				? _Utils_Tuple2(_Utils_chr(string[0] + string[1]), string.slice(2))
				: _Utils_Tuple2(_Utils_chr(string[0]), string.slice(1))
		)
		: $elm$core$Maybe$Nothing;
}

var _String_append = F2(function(a, b)
{
	return a + b;
});

function _String_length(str)
{
	return str.length;
}

var _String_map = F2(function(func, string)
{
	var len = string.length;
	var array = new Array(len);
	var i = 0;
	while (i < len)
	{
		var word = string.charCodeAt(i);
		if (0xD800 <= word && word <= 0xDBFF)
		{
			array[i] = func(_Utils_chr(string[i] + string[i+1]));
			i += 2;
			continue;
		}
		array[i] = func(_Utils_chr(string[i]));
		i++;
	}
	return array.join('');
});

var _String_filter = F2(function(isGood, str)
{
	var arr = [];
	var len = str.length;
	var i = 0;
	while (i < len)
	{
		var char = str[i];
		var word = str.charCodeAt(i);
		i++;
		if (0xD800 <= word && word <= 0xDBFF)
		{
			char += str[i];
			i++;
		}

		if (isGood(_Utils_chr(char)))
		{
			arr.push(char);
		}
	}
	return arr.join('');
});

function _String_reverse(str)
{
	var len = str.length;
	var arr = new Array(len);
	var i = 0;
	while (i < len)
	{
		var word = str.charCodeAt(i);
		if (0xD800 <= word && word <= 0xDBFF)
		{
			arr[len - i] = str[i + 1];
			i++;
			arr[len - i] = str[i - 1];
			i++;
		}
		else
		{
			arr[len - i] = str[i];
			i++;
		}
	}
	return arr.join('');
}

var _String_foldl = F3(function(func, state, string)
{
	var len = string.length;
	var i = 0;
	while (i < len)
	{
		var char = string[i];
		var word = string.charCodeAt(i);
		i++;
		if (0xD800 <= word && word <= 0xDBFF)
		{
			char += string[i];
			i++;
		}
		state = A2(func, _Utils_chr(char), state);
	}
	return state;
});

var _String_foldr = F3(function(func, state, string)
{
	var i = string.length;
	while (i--)
	{
		var char = string[i];
		var word = string.charCodeAt(i);
		if (0xDC00 <= word && word <= 0xDFFF)
		{
			i--;
			char = string[i] + char;
		}
		state = A2(func, _Utils_chr(char), state);
	}
	return state;
});

var _String_split = F2(function(sep, str)
{
	return str.split(sep);
});

var _String_join = F2(function(sep, strs)
{
	return strs.join(sep);
});

var _String_slice = F3(function(start, end, str) {
	return str.slice(start, end);
});

function _String_trim(str)
{
	return str.trim();
}

function _String_trimLeft(str)
{
	return str.replace(/^\s+/, '');
}

function _String_trimRight(str)
{
	return str.replace(/\s+$/, '');
}

function _String_words(str)
{
	return _List_fromArray(str.trim().split(/\s+/g));
}

function _String_lines(str)
{
	return _List_fromArray(str.split(/\r\n|\r|\n/g));
}

function _String_toUpper(str)
{
	return str.toUpperCase();
}

function _String_toLower(str)
{
	return str.toLowerCase();
}

var _String_any = F2(function(isGood, string)
{
	var i = string.length;
	while (i--)
	{
		var char = string[i];
		var word = string.charCodeAt(i);
		if (0xDC00 <= word && word <= 0xDFFF)
		{
			i--;
			char = string[i] + char;
		}
		if (isGood(_Utils_chr(char)))
		{
			return true;
		}
	}
	return false;
});

var _String_all = F2(function(isGood, string)
{
	var i = string.length;
	while (i--)
	{
		var char = string[i];
		var word = string.charCodeAt(i);
		if (0xDC00 <= word && word <= 0xDFFF)
		{
			i--;
			char = string[i] + char;
		}
		if (!isGood(_Utils_chr(char)))
		{
			return false;
		}
	}
	return true;
});

var _String_contains = F2(function(sub, str)
{
	return str.indexOf(sub) > -1;
});

var _String_startsWith = F2(function(sub, str)
{
	return str.indexOf(sub) === 0;
});

var _String_endsWith = F2(function(sub, str)
{
	return str.length >= sub.length &&
		str.lastIndexOf(sub) === str.length - sub.length;
});

var _String_indexes = F2(function(sub, str)
{
	var subLen = sub.length;

	if (subLen < 1)
	{
		return _List_Nil;
	}

	var i = 0;
	var is = [];

	while ((i = str.indexOf(sub, i)) > -1)
	{
		is.push(i);
		i = i + subLen;
	}

	return _List_fromArray(is);
});


// TO STRING

function _String_fromNumber(number)
{
	return number + '';
}


// INT CONVERSIONS

function _String_toInt(str)
{
	var total = 0;
	var code0 = str.charCodeAt(0);
	var start = code0 == 0x2B /* + */ || code0 == 0x2D /* - */ ? 1 : 0;

	for (var i = start; i < str.length; ++i)
	{
		var code = str.charCodeAt(i);
		if (code < 0x30 || 0x39 < code)
		{
			return $elm$core$Maybe$Nothing;
		}
		total = 10 * total + code - 0x30;
	}

	return i == start
		? $elm$core$Maybe$Nothing
		: $elm$core$Maybe$Just(code0 == 0x2D ? -total : total);
}


// FLOAT CONVERSIONS

function _String_toFloat(s)
{
	// check if it is a hex, octal, or binary number
	if (s.length === 0 || /[\sxbo]/.test(s))
	{
		return $elm$core$Maybe$Nothing;
	}
	var n = +s;
	// faster isNaN check
	return n === n ? $elm$core$Maybe$Just(n) : $elm$core$Maybe$Nothing;
}

function _String_fromList(chars)
{
	return _List_toArray(chars).join('');
}




function _Char_toCode(char)
{
	var code = char.charCodeAt(0);
	if (0xD800 <= code && code <= 0xDBFF)
	{
		return (code - 0xD800) * 0x400 + char.charCodeAt(1) - 0xDC00 + 0x10000
	}
	return code;
}

function _Char_fromCode(code)
{
	return _Utils_chr(
		(code < 0 || 0x10FFFF < code)
			? '\uFFFD'
			:
		(code <= 0xFFFF)
			? String.fromCharCode(code)
			:
		(code -= 0x10000,
			String.fromCharCode(Math.floor(code / 0x400) + 0xD800, code % 0x400 + 0xDC00)
		)
	);
}

function _Char_toUpper(char)
{
	return _Utils_chr(char.toUpperCase());
}

function _Char_toLower(char)
{
	return _Utils_chr(char.toLowerCase());
}

function _Char_toLocaleUpper(char)
{
	return _Utils_chr(char.toLocaleUpperCase());
}

function _Char_toLocaleLower(char)
{
	return _Utils_chr(char.toLocaleLowerCase());
}



/**_UNUSED/
function _Json_errorToString(error)
{
	return $elm$json$Json$Decode$errorToString(error);
}
//*/


// CORE DECODERS

function _Json_succeed(msg)
{
	return {
		$: 0,
		a: msg
	};
}

function _Json_fail(msg)
{
	return {
		$: 1,
		a: msg
	};
}

function _Json_decodePrim(decoder)
{
	return { $: 2, b: decoder };
}

var _Json_decodeInt = _Json_decodePrim(function(value) {
	return (typeof value !== 'number')
		? _Json_expecting('an INT', value)
		:
	(-2147483647 < value && value < 2147483647 && (value | 0) === value)
		? $elm$core$Result$Ok(value)
		:
	(isFinite(value) && !(value % 1))
		? $elm$core$Result$Ok(value)
		: _Json_expecting('an INT', value);
});

var _Json_decodeBool = _Json_decodePrim(function(value) {
	return (typeof value === 'boolean')
		? $elm$core$Result$Ok(value)
		: _Json_expecting('a BOOL', value);
});

var _Json_decodeFloat = _Json_decodePrim(function(value) {
	return (typeof value === 'number')
		? $elm$core$Result$Ok(value)
		: _Json_expecting('a FLOAT', value);
});

var _Json_decodeValue = _Json_decodePrim(function(value) {
	return $elm$core$Result$Ok(_Json_wrap(value));
});

var _Json_decodeString = _Json_decodePrim(function(value) {
	return (typeof value === 'string')
		? $elm$core$Result$Ok(value)
		: (value instanceof String)
			? $elm$core$Result$Ok(value + '')
			: _Json_expecting('a STRING', value);
});

function _Json_decodeList(decoder) { return { $: 3, b: decoder }; }
function _Json_decodeArray(decoder) { return { $: 4, b: decoder }; }

function _Json_decodeNull(value) { return { $: 5, c: value }; }

var _Json_decodeField = F2(function(field, decoder)
{
	return {
		$: 6,
		d: field,
		b: decoder
	};
});

var _Json_decodeIndex = F2(function(index, decoder)
{
	return {
		$: 7,
		e: index,
		b: decoder
	};
});

function _Json_decodeKeyValuePairs(decoder)
{
	return {
		$: 8,
		b: decoder
	};
}

function _Json_mapMany(f, decoders)
{
	return {
		$: 9,
		f: f,
		g: decoders
	};
}

var _Json_andThen = F2(function(callback, decoder)
{
	return {
		$: 10,
		b: decoder,
		h: callback
	};
});

function _Json_oneOf(decoders)
{
	return {
		$: 11,
		g: decoders
	};
}


// DECODING OBJECTS

var _Json_map1 = F2(function(f, d1)
{
	return _Json_mapMany(f, [d1]);
});

var _Json_map2 = F3(function(f, d1, d2)
{
	return _Json_mapMany(f, [d1, d2]);
});

var _Json_map3 = F4(function(f, d1, d2, d3)
{
	return _Json_mapMany(f, [d1, d2, d3]);
});

var _Json_map4 = F5(function(f, d1, d2, d3, d4)
{
	return _Json_mapMany(f, [d1, d2, d3, d4]);
});

var _Json_map5 = F6(function(f, d1, d2, d3, d4, d5)
{
	return _Json_mapMany(f, [d1, d2, d3, d4, d5]);
});

var _Json_map6 = F7(function(f, d1, d2, d3, d4, d5, d6)
{
	return _Json_mapMany(f, [d1, d2, d3, d4, d5, d6]);
});

var _Json_map7 = F8(function(f, d1, d2, d3, d4, d5, d6, d7)
{
	return _Json_mapMany(f, [d1, d2, d3, d4, d5, d6, d7]);
});

var _Json_map8 = F9(function(f, d1, d2, d3, d4, d5, d6, d7, d8)
{
	return _Json_mapMany(f, [d1, d2, d3, d4, d5, d6, d7, d8]);
});


// DECODE

var _Json_runOnString = F2(function(decoder, string)
{
	try
	{
		var value = JSON.parse(string);
		return _Json_runHelp(decoder, value);
	}
	catch (e)
	{
		return $elm$core$Result$Err(A2($elm$json$Json$Decode$Failure, 'This is not valid JSON! ' + e.message, _Json_wrap(string)));
	}
});

var _Json_run = F2(function(decoder, value)
{
	return _Json_runHelp(decoder, _Json_unwrap(value));
});

function _Json_runHelp(decoder, value)
{
	switch (decoder.$)
	{
		case 2:
			return decoder.b(value);

		case 5:
			return (value === null)
				? $elm$core$Result$Ok(decoder.c)
				: _Json_expecting('null', value);

		case 3:
			if (!_Json_isArray(value))
			{
				return _Json_expecting('a LIST', value);
			}
			return _Json_runArrayDecoder(decoder.b, value, _List_fromArray);

		case 4:
			if (!_Json_isArray(value))
			{
				return _Json_expecting('an ARRAY', value);
			}
			return _Json_runArrayDecoder(decoder.b, value, _Json_toElmArray);

		case 6:
			var field = decoder.d;
			if (typeof value !== 'object' || value === null || !(field in value))
			{
				return _Json_expecting('an OBJECT with a field named `' + field + '`', value);
			}
			var result = _Json_runHelp(decoder.b, value[field]);
			return ($elm$core$Result$isOk(result)) ? result : $elm$core$Result$Err(A2($elm$json$Json$Decode$Field, field, result.a));

		case 7:
			var index = decoder.e;
			if (!_Json_isArray(value))
			{
				return _Json_expecting('an ARRAY', value);
			}
			if (index >= value.length)
			{
				return _Json_expecting('a LONGER array. Need index ' + index + ' but only see ' + value.length + ' entries', value);
			}
			var result = _Json_runHelp(decoder.b, value[index]);
			return ($elm$core$Result$isOk(result)) ? result : $elm$core$Result$Err(A2($elm$json$Json$Decode$Index, index, result.a));

		case 8:
			if (typeof value !== 'object' || value === null || _Json_isArray(value))
			{
				return _Json_expecting('an OBJECT', value);
			}

			var keyValuePairs = _List_Nil;
			// TODO test perf of Object.keys and switch when support is good enough
			for (var key in value)
			{
				if (value.hasOwnProperty(key))
				{
					var result = _Json_runHelp(decoder.b, value[key]);
					if (!$elm$core$Result$isOk(result))
					{
						return $elm$core$Result$Err(A2($elm$json$Json$Decode$Field, key, result.a));
					}
					keyValuePairs = _List_Cons(_Utils_Tuple2(key, result.a), keyValuePairs);
				}
			}
			return $elm$core$Result$Ok($elm$core$List$reverse(keyValuePairs));

		case 9:
			var answer = decoder.f;
			var decoders = decoder.g;
			for (var i = 0; i < decoders.length; i++)
			{
				var result = _Json_runHelp(decoders[i], value);
				if (!$elm$core$Result$isOk(result))
				{
					return result;
				}
				answer = answer(result.a);
			}
			return $elm$core$Result$Ok(answer);

		case 10:
			var result = _Json_runHelp(decoder.b, value);
			return (!$elm$core$Result$isOk(result))
				? result
				: _Json_runHelp(decoder.h(result.a), value);

		case 11:
			var errors = _List_Nil;
			for (var temp = decoder.g; temp.b; temp = temp.b) // WHILE_CONS
			{
				var result = _Json_runHelp(temp.a, value);
				if ($elm$core$Result$isOk(result))
				{
					return result;
				}
				errors = _List_Cons(result.a, errors);
			}
			return $elm$core$Result$Err($elm$json$Json$Decode$OneOf($elm$core$List$reverse(errors)));

		case 1:
			return $elm$core$Result$Err(A2($elm$json$Json$Decode$Failure, decoder.a, _Json_wrap(value)));

		case 0:
			return $elm$core$Result$Ok(decoder.a);
	}
}

function _Json_runArrayDecoder(decoder, value, toElmValue)
{
	var len = value.length;
	var array = new Array(len);
	for (var i = 0; i < len; i++)
	{
		var result = _Json_runHelp(decoder, value[i]);
		if (!$elm$core$Result$isOk(result))
		{
			return $elm$core$Result$Err(A2($elm$json$Json$Decode$Index, i, result.a));
		}
		array[i] = result.a;
	}
	return $elm$core$Result$Ok(toElmValue(array));
}

function _Json_isArray(value)
{
	return Array.isArray(value) || (typeof FileList !== 'undefined' && value instanceof FileList);
}

function _Json_toElmArray(array)
{
	return A2($elm$core$Array$initialize, array.length, function(i) { return array[i]; });
}

function _Json_expecting(type, value)
{
	return $elm$core$Result$Err(A2($elm$json$Json$Decode$Failure, 'Expecting ' + type, _Json_wrap(value)));
}


// EQUALITY

function _Json_equality(x, y)
{
	if (x === y)
	{
		return true;
	}

	if (x.$ !== y.$)
	{
		return false;
	}

	switch (x.$)
	{
		case 0:
		case 1:
			return x.a === y.a;

		case 2:
			return x.b === y.b;

		case 5:
			return x.c === y.c;

		case 3:
		case 4:
		case 8:
			return _Json_equality(x.b, y.b);

		case 6:
			return x.d === y.d && _Json_equality(x.b, y.b);

		case 7:
			return x.e === y.e && _Json_equality(x.b, y.b);

		case 9:
			return x.f === y.f && _Json_listEquality(x.g, y.g);

		case 10:
			return x.h === y.h && _Json_equality(x.b, y.b);

		case 11:
			return _Json_listEquality(x.g, y.g);
	}
}

function _Json_listEquality(aDecoders, bDecoders)
{
	var len = aDecoders.length;
	if (len !== bDecoders.length)
	{
		return false;
	}
	for (var i = 0; i < len; i++)
	{
		if (!_Json_equality(aDecoders[i], bDecoders[i]))
		{
			return false;
		}
	}
	return true;
}


// ENCODE

var _Json_encode = F2(function(indentLevel, value)
{
	return JSON.stringify(_Json_unwrap(value), null, indentLevel) + '';
});

function _Json_wrap_UNUSED(value) { return { $: 0, a: value }; }
function _Json_unwrap_UNUSED(value) { return value.a; }

function _Json_wrap(value) { return value; }
function _Json_unwrap(value) { return value; }

function _Json_emptyArray() { return []; }
function _Json_emptyObject() { return {}; }

var _Json_addField = F3(function(key, value, object)
{
	object[key] = _Json_unwrap(value);
	return object;
});

function _Json_addEntry(func)
{
	return F2(function(entry, array)
	{
		array.push(_Json_unwrap(func(entry)));
		return array;
	});
}

var _Json_encodeNull = _Json_wrap(null);



// TASKS

function _Scheduler_succeed(value)
{
	return {
		$: 0,
		a: value
	};
}

function _Scheduler_fail(error)
{
	return {
		$: 1,
		a: error
	};
}

function _Scheduler_binding(callback)
{
	return {
		$: 2,
		b: callback,
		c: null
	};
}

var _Scheduler_andThen = F2(function(callback, task)
{
	return {
		$: 3,
		b: callback,
		d: task
	};
});

var _Scheduler_onError = F2(function(callback, task)
{
	return {
		$: 4,
		b: callback,
		d: task
	};
});

function _Scheduler_receive(callback)
{
	return {
		$: 5,
		b: callback
	};
}


// PROCESSES

var _Scheduler_guid = 0;

function _Scheduler_rawSpawn(task)
{
	var proc = {
		$: 0,
		e: _Scheduler_guid++,
		f: task,
		g: null,
		h: []
	};

	_Scheduler_enqueue(proc);

	return proc;
}

function _Scheduler_spawn(task)
{
	return _Scheduler_binding(function(callback) {
		callback(_Scheduler_succeed(_Scheduler_rawSpawn(task)));
	});
}

function _Scheduler_rawSend(proc, msg)
{
	proc.h.push(msg);
	_Scheduler_enqueue(proc);
}

var _Scheduler_send = F2(function(proc, msg)
{
	return _Scheduler_binding(function(callback) {
		_Scheduler_rawSend(proc, msg);
		callback(_Scheduler_succeed(_Utils_Tuple0));
	});
});

function _Scheduler_kill(proc)
{
	return _Scheduler_binding(function(callback) {
		var task = proc.f;
		if (task.$ === 2 && task.c)
		{
			task.c();
		}

		proc.f = null;

		callback(_Scheduler_succeed(_Utils_Tuple0));
	});
}


/* STEP PROCESSES

type alias Process =
  { $ : tag
  , id : unique_id
  , root : Task
  , stack : null | { $: SUCCEED | FAIL, a: callback, b: stack }
  , mailbox : [msg]
  }

*/


var _Scheduler_working = false;
var _Scheduler_queue = [];


function _Scheduler_enqueue(proc)
{
	_Scheduler_queue.push(proc);
	if (_Scheduler_working)
	{
		return;
	}
	_Scheduler_working = true;
	while (proc = _Scheduler_queue.shift())
	{
		_Scheduler_step(proc);
	}
	_Scheduler_working = false;
}


function _Scheduler_step(proc)
{
	while (proc.f)
	{
		var rootTag = proc.f.$;
		if (rootTag === 0 || rootTag === 1)
		{
			while (proc.g && proc.g.$ !== rootTag)
			{
				proc.g = proc.g.i;
			}
			if (!proc.g)
			{
				return;
			}
			proc.f = proc.g.b(proc.f.a);
			proc.g = proc.g.i;
		}
		else if (rootTag === 2)
		{
			proc.f.c = proc.f.b(function(newRoot) {
				proc.f = newRoot;
				_Scheduler_enqueue(proc);
			});
			return;
		}
		else if (rootTag === 5)
		{
			if (proc.h.length === 0)
			{
				return;
			}
			proc.f = proc.f.b(proc.h.shift());
		}
		else // if (rootTag === 3 || rootTag === 4)
		{
			proc.g = {
				$: rootTag === 3 ? 0 : 1,
				b: proc.f.b,
				i: proc.g
			};
			proc.f = proc.f.d;
		}
	}
}



function _Process_sleep(time)
{
	return _Scheduler_binding(function(callback) {
		var id = setTimeout(function() {
			callback(_Scheduler_succeed(_Utils_Tuple0));
		}, time);

		return function() { clearTimeout(id); };
	});
}




// PROGRAMS


var _Platform_worker = F4(function(impl, flagDecoder, debugMetadata, args)
{
	return _Platform_initialize(
		flagDecoder,
		args,
		impl.bZ,
		impl.cq,
		impl.ci,
		function() { return function() {} }
	);
});



// INITIALIZE A PROGRAM


function _Platform_initialize(flagDecoder, args, init, update, subscriptions, stepperBuilder)
{
	var result = A2(_Json_run, flagDecoder, _Json_wrap(args ? args['flags'] : undefined));
	$elm$core$Result$isOk(result) || _Debug_crash(2 /**_UNUSED/, _Json_errorToString(result.a) /**/);
	var managers = {};
	var initPair = init(result.a);
	var model = initPair.a;
	var stepper = stepperBuilder(sendToApp, model);
	var ports = _Platform_setupEffects(managers, sendToApp);

	function sendToApp(msg, viewMetadata)
	{
		var pair = A2(update, msg, model);
		stepper(model = pair.a, viewMetadata);
		_Platform_enqueueEffects(managers, pair.b, subscriptions(model));
	}

	_Platform_enqueueEffects(managers, initPair.b, subscriptions(model));

	return ports ? { ports: ports } : {};
}



// TRACK PRELOADS
//
// This is used by code in elm/browser and elm/http
// to register any HTTP requests that are triggered by init.
//


var _Platform_preload;


function _Platform_registerPreload(url)
{
	_Platform_preload.add(url);
}



// EFFECT MANAGERS


var _Platform_effectManagers = {};


function _Platform_setupEffects(managers, sendToApp)
{
	var ports;

	// setup all necessary effect managers
	for (var key in _Platform_effectManagers)
	{
		var manager = _Platform_effectManagers[key];

		if (manager.a)
		{
			ports = ports || {};
			ports[key] = manager.a(key, sendToApp);
		}

		managers[key] = _Platform_instantiateManager(manager, sendToApp);
	}

	return ports;
}


function _Platform_createManager(init, onEffects, onSelfMsg, cmdMap, subMap)
{
	return {
		b: init,
		c: onEffects,
		d: onSelfMsg,
		e: cmdMap,
		f: subMap
	};
}


function _Platform_instantiateManager(info, sendToApp)
{
	var router = {
		g: sendToApp,
		h: undefined
	};

	var onEffects = info.c;
	var onSelfMsg = info.d;
	var cmdMap = info.e;
	var subMap = info.f;

	function loop(state)
	{
		return A2(_Scheduler_andThen, loop, _Scheduler_receive(function(msg)
		{
			var value = msg.a;

			if (msg.$ === 0)
			{
				return A3(onSelfMsg, router, value, state);
			}

			return cmdMap && subMap
				? A4(onEffects, router, value.i, value.j, state)
				: A3(onEffects, router, cmdMap ? value.i : value.j, state);
		}));
	}

	return router.h = _Scheduler_rawSpawn(A2(_Scheduler_andThen, loop, info.b));
}



// ROUTING


var _Platform_sendToApp = F2(function(router, msg)
{
	return _Scheduler_binding(function(callback)
	{
		router.g(msg);
		callback(_Scheduler_succeed(_Utils_Tuple0));
	});
});


var _Platform_sendToSelf = F2(function(router, msg)
{
	return A2(_Scheduler_send, router.h, {
		$: 0,
		a: msg
	});
});



// BAGS


function _Platform_leaf(home)
{
	return function(value)
	{
		return {
			$: 1,
			k: home,
			l: value
		};
	};
}


function _Platform_batch(list)
{
	return {
		$: 2,
		m: list
	};
}


var _Platform_map = F2(function(tagger, bag)
{
	return {
		$: 3,
		n: tagger,
		o: bag
	}
});



// PIPE BAGS INTO EFFECT MANAGERS
//
// Effects must be queued!
//
// Say your init contains a synchronous command, like Time.now or Time.here
//
//   - This will produce a batch of effects (FX_1)
//   - The synchronous task triggers the subsequent `update` call
//   - This will produce a batch of effects (FX_2)
//
// If we just start dispatching FX_2, subscriptions from FX_2 can be processed
// before subscriptions from FX_1. No good! Earlier versions of this code had
// this problem, leading to these reports:
//
//   https://github.com/elm/core/issues/980
//   https://github.com/elm/core/pull/981
//   https://github.com/elm/compiler/issues/1776
//
// The queue is necessary to avoid ordering issues for synchronous commands.


// Why use true/false here? Why not just check the length of the queue?
// The goal is to detect "are we currently dispatching effects?" If we
// are, we need to bail and let the ongoing while loop handle things.
//
// Now say the queue has 1 element. When we dequeue the final element,
// the queue will be empty, but we are still actively dispatching effects.
// So you could get queue jumping in a really tricky category of cases.
//
var _Platform_effectsQueue = [];
var _Platform_effectsActive = false;


function _Platform_enqueueEffects(managers, cmdBag, subBag)
{
	_Platform_effectsQueue.push({ p: managers, q: cmdBag, r: subBag });

	if (_Platform_effectsActive) return;

	_Platform_effectsActive = true;
	for (var fx; fx = _Platform_effectsQueue.shift(); )
	{
		_Platform_dispatchEffects(fx.p, fx.q, fx.r);
	}
	_Platform_effectsActive = false;
}


function _Platform_dispatchEffects(managers, cmdBag, subBag)
{
	var effectsDict = {};
	_Platform_gatherEffects(true, cmdBag, effectsDict, null);
	_Platform_gatherEffects(false, subBag, effectsDict, null);

	for (var home in managers)
	{
		_Scheduler_rawSend(managers[home], {
			$: 'fx',
			a: effectsDict[home] || { i: _List_Nil, j: _List_Nil }
		});
	}
}


function _Platform_gatherEffects(isCmd, bag, effectsDict, taggers)
{
	switch (bag.$)
	{
		case 1:
			var home = bag.k;
			var effect = _Platform_toEffect(isCmd, home, taggers, bag.l);
			effectsDict[home] = _Platform_insert(isCmd, effect, effectsDict[home]);
			return;

		case 2:
			for (var list = bag.m; list.b; list = list.b) // WHILE_CONS
			{
				_Platform_gatherEffects(isCmd, list.a, effectsDict, taggers);
			}
			return;

		case 3:
			_Platform_gatherEffects(isCmd, bag.o, effectsDict, {
				s: bag.n,
				t: taggers
			});
			return;
	}
}


function _Platform_toEffect(isCmd, home, taggers, value)
{
	function applyTaggers(x)
	{
		for (var temp = taggers; temp; temp = temp.t)
		{
			x = temp.s(x);
		}
		return x;
	}

	var map = isCmd
		? _Platform_effectManagers[home].e
		: _Platform_effectManagers[home].f;

	return A2(map, applyTaggers, value)
}


function _Platform_insert(isCmd, newEffect, effects)
{
	effects = effects || { i: _List_Nil, j: _List_Nil };

	isCmd
		? (effects.i = _List_Cons(newEffect, effects.i))
		: (effects.j = _List_Cons(newEffect, effects.j));

	return effects;
}



// PORTS


function _Platform_checkPortName(name)
{
	if (_Platform_effectManagers[name])
	{
		_Debug_crash(3, name)
	}
}



// OUTGOING PORTS


function _Platform_outgoingPort(name, converter)
{
	_Platform_checkPortName(name);
	_Platform_effectManagers[name] = {
		e: _Platform_outgoingPortMap,
		u: converter,
		a: _Platform_setupOutgoingPort
	};
	return _Platform_leaf(name);
}


var _Platform_outgoingPortMap = F2(function(tagger, value) { return value; });


function _Platform_setupOutgoingPort(name)
{
	var subs = [];
	var converter = _Platform_effectManagers[name].u;

	// CREATE MANAGER

	var init = _Process_sleep(0);

	_Platform_effectManagers[name].b = init;
	_Platform_effectManagers[name].c = F3(function(router, cmdList, state)
	{
		for ( ; cmdList.b; cmdList = cmdList.b) // WHILE_CONS
		{
			// grab a separate reference to subs in case unsubscribe is called
			var currentSubs = subs;
			var value = _Json_unwrap(converter(cmdList.a));
			for (var i = 0; i < currentSubs.length; i++)
			{
				currentSubs[i](value);
			}
		}
		return init;
	});

	// PUBLIC API

	function subscribe(callback)
	{
		subs.push(callback);
	}

	function unsubscribe(callback)
	{
		// copy subs into a new array in case unsubscribe is called within a
		// subscribed callback
		subs = subs.slice();
		var index = subs.indexOf(callback);
		if (index >= 0)
		{
			subs.splice(index, 1);
		}
	}

	return {
		subscribe: subscribe,
		unsubscribe: unsubscribe
	};
}



// INCOMING PORTS


function _Platform_incomingPort(name, converter)
{
	_Platform_checkPortName(name);
	_Platform_effectManagers[name] = {
		f: _Platform_incomingPortMap,
		u: converter,
		a: _Platform_setupIncomingPort
	};
	return _Platform_leaf(name);
}


var _Platform_incomingPortMap = F2(function(tagger, finalTagger)
{
	return function(value)
	{
		return tagger(finalTagger(value));
	};
});


function _Platform_setupIncomingPort(name, sendToApp)
{
	var subs = _List_Nil;
	var converter = _Platform_effectManagers[name].u;

	// CREATE MANAGER

	var init = _Scheduler_succeed(null);

	_Platform_effectManagers[name].b = init;
	_Platform_effectManagers[name].c = F3(function(router, subList, state)
	{
		subs = subList;
		return init;
	});

	// PUBLIC API

	function send(incomingValue)
	{
		var result = A2(_Json_run, converter, _Json_wrap(incomingValue));

		$elm$core$Result$isOk(result) || _Debug_crash(4, name, result.a);

		var value = result.a;
		for (var temp = subs; temp.b; temp = temp.b) // WHILE_CONS
		{
			sendToApp(temp.a(value));
		}
	}

	return { send: send };
}



// EXPORT ELM MODULES
//
// Have DEBUG and PROD versions so that we can (1) give nicer errors in
// debug mode and (2) not pay for the bits needed for that in prod mode.
//


function _Platform_export(exports)
{
	scope['Elm']
		? _Platform_mergeExportsProd(scope['Elm'], exports)
		: scope['Elm'] = exports;
}


function _Platform_mergeExportsProd(obj, exports)
{
	for (var name in exports)
	{
		(name in obj)
			? (name == 'init')
				? _Debug_crash(6)
				: _Platform_mergeExportsProd(obj[name], exports[name])
			: (obj[name] = exports[name]);
	}
}


function _Platform_export_UNUSED(exports)
{
	scope['Elm']
		? _Platform_mergeExportsDebug('Elm', scope['Elm'], exports)
		: scope['Elm'] = exports;
}


function _Platform_mergeExportsDebug(moduleName, obj, exports)
{
	for (var name in exports)
	{
		(name in obj)
			? (name == 'init')
				? _Debug_crash(6, moduleName)
				: _Platform_mergeExportsDebug(moduleName + '.' + name, obj[name], exports[name])
			: (obj[name] = exports[name]);
	}
}




// HELPERS


var _VirtualDom_divertHrefToApp;

var _VirtualDom_doc = typeof document !== 'undefined' ? document : {};


function _VirtualDom_appendChild(parent, child)
{
	parent.appendChild(child);
}

var _VirtualDom_init = F4(function(virtualNode, flagDecoder, debugMetadata, args)
{
	// NOTE: this function needs _Platform_export available to work

	/**/
	var node = args['node'];
	//*/
	/**_UNUSED/
	var node = args && args['node'] ? args['node'] : _Debug_crash(0);
	//*/

	node.parentNode.replaceChild(
		_VirtualDom_render(virtualNode, function() {}),
		node
	);

	return {};
});



// TEXT


function _VirtualDom_text(string)
{
	return {
		$: 0,
		a: string
	};
}



// NODE


var _VirtualDom_nodeNS = F2(function(namespace, tag)
{
	return F2(function(factList, kidList)
	{
		for (var kids = [], descendantsCount = 0; kidList.b; kidList = kidList.b) // WHILE_CONS
		{
			var kid = kidList.a;
			descendantsCount += (kid.b || 0);
			kids.push(kid);
		}
		descendantsCount += kids.length;

		return {
			$: 1,
			c: tag,
			d: _VirtualDom_organizeFacts(factList),
			e: kids,
			f: namespace,
			b: descendantsCount
		};
	});
});


var _VirtualDom_node = _VirtualDom_nodeNS(undefined);



// KEYED NODE


var _VirtualDom_keyedNodeNS = F2(function(namespace, tag)
{
	return F2(function(factList, kidList)
	{
		for (var kids = [], descendantsCount = 0; kidList.b; kidList = kidList.b) // WHILE_CONS
		{
			var kid = kidList.a;
			descendantsCount += (kid.b.b || 0);
			kids.push(kid);
		}
		descendantsCount += kids.length;

		return {
			$: 2,
			c: tag,
			d: _VirtualDom_organizeFacts(factList),
			e: kids,
			f: namespace,
			b: descendantsCount
		};
	});
});


var _VirtualDom_keyedNode = _VirtualDom_keyedNodeNS(undefined);



// CUSTOM


function _VirtualDom_custom(factList, model, render, diff)
{
	return {
		$: 3,
		d: _VirtualDom_organizeFacts(factList),
		g: model,
		h: render,
		i: diff
	};
}



// MAP


var _VirtualDom_map = F2(function(tagger, node)
{
	return {
		$: 4,
		j: tagger,
		k: node,
		b: 1 + (node.b || 0)
	};
});



// LAZY


function _VirtualDom_thunk(refs, thunk)
{
	return {
		$: 5,
		l: refs,
		m: thunk,
		k: undefined
	};
}

var _VirtualDom_lazy = F2(function(func, a)
{
	return _VirtualDom_thunk([func, a], function() {
		return func(a);
	});
});

var _VirtualDom_lazy2 = F3(function(func, a, b)
{
	return _VirtualDom_thunk([func, a, b], function() {
		return A2(func, a, b);
	});
});

var _VirtualDom_lazy3 = F4(function(func, a, b, c)
{
	return _VirtualDom_thunk([func, a, b, c], function() {
		return A3(func, a, b, c);
	});
});

var _VirtualDom_lazy4 = F5(function(func, a, b, c, d)
{
	return _VirtualDom_thunk([func, a, b, c, d], function() {
		return A4(func, a, b, c, d);
	});
});

var _VirtualDom_lazy5 = F6(function(func, a, b, c, d, e)
{
	return _VirtualDom_thunk([func, a, b, c, d, e], function() {
		return A5(func, a, b, c, d, e);
	});
});

var _VirtualDom_lazy6 = F7(function(func, a, b, c, d, e, f)
{
	return _VirtualDom_thunk([func, a, b, c, d, e, f], function() {
		return A6(func, a, b, c, d, e, f);
	});
});

var _VirtualDom_lazy7 = F8(function(func, a, b, c, d, e, f, g)
{
	return _VirtualDom_thunk([func, a, b, c, d, e, f, g], function() {
		return A7(func, a, b, c, d, e, f, g);
	});
});

var _VirtualDom_lazy8 = F9(function(func, a, b, c, d, e, f, g, h)
{
	return _VirtualDom_thunk([func, a, b, c, d, e, f, g, h], function() {
		return A8(func, a, b, c, d, e, f, g, h);
	});
});



// FACTS


var _VirtualDom_on = F2(function(key, handler)
{
	return {
		$: 'a0',
		n: key,
		o: handler
	};
});
var _VirtualDom_style = F2(function(key, value)
{
	return {
		$: 'a1',
		n: key,
		o: value
	};
});
var _VirtualDom_property = F2(function(key, value)
{
	return {
		$: 'a2',
		n: key,
		o: value
	};
});
var _VirtualDom_attribute = F2(function(key, value)
{
	return {
		$: 'a3',
		n: key,
		o: value
	};
});
var _VirtualDom_attributeNS = F3(function(namespace, key, value)
{
	return {
		$: 'a4',
		n: key,
		o: { f: namespace, o: value }
	};
});



// XSS ATTACK VECTOR CHECKS
//
// For some reason, tabs can appear in href protocols and it still works.
// So '\tjava\tSCRIPT:alert("!!!")' and 'javascript:alert("!!!")' are the same
// in practice. That is why _VirtualDom_RE_js and _VirtualDom_RE_js_html look
// so freaky.
//
// Pulling the regular expressions out to the top level gives a slight speed
// boost in small benchmarks (4-10%) but hoisting values to reduce allocation
// can be unpredictable in large programs where JIT may have a harder time with
// functions are not fully self-contained. The benefit is more that the js and
// js_html ones are so weird that I prefer to see them near each other.


var _VirtualDom_RE_script = /^script$/i;
var _VirtualDom_RE_on_formAction = /^(on|formAction$)/i;
var _VirtualDom_RE_js = /^\s*j\s*a\s*v\s*a\s*s\s*c\s*r\s*i\s*p\s*t\s*:/i;
var _VirtualDom_RE_js_html = /^\s*(j\s*a\s*v\s*a\s*s\s*c\s*r\s*i\s*p\s*t\s*:|d\s*a\s*t\s*a\s*:\s*t\s*e\s*x\s*t\s*\/\s*h\s*t\s*m\s*l\s*(,|;))/i;


function _VirtualDom_noScript(tag)
{
	return _VirtualDom_RE_script.test(tag) ? 'p' : tag;
}

function _VirtualDom_noOnOrFormAction(key)
{
	return _VirtualDom_RE_on_formAction.test(key) ? 'data-' + key : key;
}

function _VirtualDom_noInnerHtmlOrFormAction(key)
{
	return key == 'innerHTML' || key == 'formAction' ? 'data-' + key : key;
}

function _VirtualDom_noJavaScriptUri(value)
{
	return _VirtualDom_RE_js.test(value)
		? /**/''//*//**_UNUSED/'javascript:alert("This is an XSS vector. Please use ports or web components instead.")'//*/
		: value;
}

function _VirtualDom_noJavaScriptOrHtmlUri(value)
{
	return _VirtualDom_RE_js_html.test(value)
		? /**/''//*//**_UNUSED/'javascript:alert("This is an XSS vector. Please use ports or web components instead.")'//*/
		: value;
}

function _VirtualDom_noJavaScriptOrHtmlJson(value)
{
	return (typeof _Json_unwrap(value) === 'string' && _VirtualDom_RE_js_html.test(_Json_unwrap(value)))
		? _Json_wrap(
			/**/''//*//**_UNUSED/'javascript:alert("This is an XSS vector. Please use ports or web components instead.")'//*/
		) : value;
}



// MAP FACTS


var _VirtualDom_mapAttribute = F2(function(func, attr)
{
	return (attr.$ === 'a0')
		? A2(_VirtualDom_on, attr.n, _VirtualDom_mapHandler(func, attr.o))
		: attr;
});

function _VirtualDom_mapHandler(func, handler)
{
	var tag = $elm$virtual_dom$VirtualDom$toHandlerInt(handler);

	// 0 = Normal
	// 1 = MayStopPropagation
	// 2 = MayPreventDefault
	// 3 = Custom

	return {
		$: handler.$,
		a:
			!tag
				? A2($elm$json$Json$Decode$map, func, handler.a)
				:
			A3($elm$json$Json$Decode$map2,
				tag < 3
					? _VirtualDom_mapEventTuple
					: _VirtualDom_mapEventRecord,
				$elm$json$Json$Decode$succeed(func),
				handler.a
			)
	};
}

var _VirtualDom_mapEventTuple = F2(function(func, tuple)
{
	return _Utils_Tuple2(func(tuple.a), tuple.b);
});

var _VirtualDom_mapEventRecord = F2(function(func, record)
{
	return {
		aj: func(record.aj),
		aA: record.aA,
		at: record.at
	}
});



// ORGANIZE FACTS


function _VirtualDom_organizeFacts(factList)
{
	for (var facts = {}; factList.b; factList = factList.b) // WHILE_CONS
	{
		var entry = factList.a;

		var tag = entry.$;
		var key = entry.n;
		var value = entry.o;

		if (tag === 'a2')
		{
			(key === 'className')
				? _VirtualDom_addClass(facts, key, _Json_unwrap(value))
				: facts[key] = _Json_unwrap(value);

			continue;
		}

		var subFacts = facts[tag] || (facts[tag] = {});
		(tag === 'a3' && key === 'class')
			? _VirtualDom_addClass(subFacts, key, value)
			: subFacts[key] = value;
	}

	return facts;
}

function _VirtualDom_addClass(object, key, newClass)
{
	var classes = object[key];
	object[key] = classes ? classes + ' ' + newClass : newClass;
}



// RENDER


function _VirtualDom_render(vNode, eventNode)
{
	var tag = vNode.$;

	if (tag === 5)
	{
		return _VirtualDom_render(vNode.k || (vNode.k = vNode.m()), eventNode);
	}

	if (tag === 0)
	{
		return _VirtualDom_doc.createTextNode(vNode.a);
	}

	if (tag === 4)
	{
		var subNode = vNode.k;
		var tagger = vNode.j;

		while (subNode.$ === 4)
		{
			typeof tagger !== 'object'
				? tagger = [tagger, subNode.j]
				: tagger.push(subNode.j);

			subNode = subNode.k;
		}

		var subEventRoot = { j: tagger, p: eventNode };
		var domNode = _VirtualDom_render(subNode, subEventRoot);
		domNode.elm_event_node_ref = subEventRoot;
		return domNode;
	}

	if (tag === 3)
	{
		var domNode = vNode.h(vNode.g);
		_VirtualDom_applyFacts(domNode, eventNode, vNode.d);
		return domNode;
	}

	// at this point `tag` must be 1 or 2

	var domNode = vNode.f
		? _VirtualDom_doc.createElementNS(vNode.f, vNode.c)
		: _VirtualDom_doc.createElement(vNode.c);

	if (_VirtualDom_divertHrefToApp && vNode.c == 'a')
	{
		domNode.addEventListener('click', _VirtualDom_divertHrefToApp(domNode));
	}

	_VirtualDom_applyFacts(domNode, eventNode, vNode.d);

	for (var kids = vNode.e, i = 0; i < kids.length; i++)
	{
		_VirtualDom_appendChild(domNode, _VirtualDom_render(tag === 1 ? kids[i] : kids[i].b, eventNode));
	}

	return domNode;
}



// APPLY FACTS


function _VirtualDom_applyFacts(domNode, eventNode, facts)
{
	for (var key in facts)
	{
		var value = facts[key];

		key === 'a1'
			? _VirtualDom_applyStyles(domNode, value)
			:
		key === 'a0'
			? _VirtualDom_applyEvents(domNode, eventNode, value)
			:
		key === 'a3'
			? _VirtualDom_applyAttrs(domNode, value)
			:
		key === 'a4'
			? _VirtualDom_applyAttrsNS(domNode, value)
			:
		((key !== 'value' && key !== 'checked') || domNode[key] !== value) && (domNode[key] = value);
	}
}



// APPLY STYLES


function _VirtualDom_applyStyles(domNode, styles)
{
	var domNodeStyle = domNode.style;

	for (var key in styles)
	{
		domNodeStyle[key] = styles[key];
	}
}



// APPLY ATTRS


function _VirtualDom_applyAttrs(domNode, attrs)
{
	for (var key in attrs)
	{
		var value = attrs[key];
		typeof value !== 'undefined'
			? domNode.setAttribute(key, value)
			: domNode.removeAttribute(key);
	}
}



// APPLY NAMESPACED ATTRS


function _VirtualDom_applyAttrsNS(domNode, nsAttrs)
{
	for (var key in nsAttrs)
	{
		var pair = nsAttrs[key];
		var namespace = pair.f;
		var value = pair.o;

		typeof value !== 'undefined'
			? domNode.setAttributeNS(namespace, key, value)
			: domNode.removeAttributeNS(namespace, key);
	}
}



// APPLY EVENTS


function _VirtualDom_applyEvents(domNode, eventNode, events)
{
	var allCallbacks = domNode.elmFs || (domNode.elmFs = {});

	for (var key in events)
	{
		var newHandler = events[key];
		var oldCallback = allCallbacks[key];

		if (!newHandler)
		{
			domNode.removeEventListener(key, oldCallback);
			allCallbacks[key] = undefined;
			continue;
		}

		if (oldCallback)
		{
			var oldHandler = oldCallback.q;
			if (oldHandler.$ === newHandler.$)
			{
				oldCallback.q = newHandler;
				continue;
			}
			domNode.removeEventListener(key, oldCallback);
		}

		oldCallback = _VirtualDom_makeCallback(eventNode, newHandler);
		domNode.addEventListener(key, oldCallback,
			_VirtualDom_passiveSupported
			&& { passive: $elm$virtual_dom$VirtualDom$toHandlerInt(newHandler) < 2 }
		);
		allCallbacks[key] = oldCallback;
	}
}



// PASSIVE EVENTS


var _VirtualDom_passiveSupported;

try
{
	window.addEventListener('t', null, Object.defineProperty({}, 'passive', {
		get: function() { _VirtualDom_passiveSupported = true; }
	}));
}
catch(e) {}



// EVENT HANDLERS


function _VirtualDom_makeCallback(eventNode, initialHandler)
{
	function callback(event)
	{
		var handler = callback.q;
		var result = _Json_runHelp(handler.a, event);

		if (!$elm$core$Result$isOk(result))
		{
			return;
		}

		var tag = $elm$virtual_dom$VirtualDom$toHandlerInt(handler);

		// 0 = Normal
		// 1 = MayStopPropagation
		// 2 = MayPreventDefault
		// 3 = Custom

		var value = result.a;
		var message = !tag ? value : tag < 3 ? value.a : value.aj;
		var stopPropagation = tag == 1 ? value.b : tag == 3 && value.aA;
		var currentEventNode = (
			stopPropagation && event.stopPropagation(),
			(tag == 2 ? value.b : tag == 3 && value.at) && event.preventDefault(),
			eventNode
		);
		var tagger;
		var i;
		while (tagger = currentEventNode.j)
		{
			if (typeof tagger == 'function')
			{
				message = tagger(message);
			}
			else
			{
				for (var i = tagger.length; i--; )
				{
					message = tagger[i](message);
				}
			}
			currentEventNode = currentEventNode.p;
		}
		currentEventNode(message, stopPropagation); // stopPropagation implies isSync
	}

	callback.q = initialHandler;

	return callback;
}

function _VirtualDom_equalEvents(x, y)
{
	return x.$ == y.$ && _Json_equality(x.a, y.a);
}



// DIFF


// TODO: Should we do patches like in iOS?
//
// type Patch
//   = At Int Patch
//   | Batch (List Patch)
//   | Change ...
//
// How could it not be better?
//
function _VirtualDom_diff(x, y)
{
	var patches = [];
	_VirtualDom_diffHelp(x, y, patches, 0);
	return patches;
}


function _VirtualDom_pushPatch(patches, type, index, data)
{
	var patch = {
		$: type,
		r: index,
		s: data,
		t: undefined,
		u: undefined
	};
	patches.push(patch);
	return patch;
}


function _VirtualDom_diffHelp(x, y, patches, index)
{
	if (x === y)
	{
		return;
	}

	var xType = x.$;
	var yType = y.$;

	// Bail if you run into different types of nodes. Implies that the
	// structure has changed significantly and it's not worth a diff.
	if (xType !== yType)
	{
		if (xType === 1 && yType === 2)
		{
			y = _VirtualDom_dekey(y);
			yType = 1;
		}
		else
		{
			_VirtualDom_pushPatch(patches, 0, index, y);
			return;
		}
	}

	// Now we know that both nodes are the same $.
	switch (yType)
	{
		case 5:
			var xRefs = x.l;
			var yRefs = y.l;
			var i = xRefs.length;
			var same = i === yRefs.length;
			while (same && i--)
			{
				same = xRefs[i] === yRefs[i];
			}
			if (same)
			{
				y.k = x.k;
				return;
			}
			y.k = y.m();
			var subPatches = [];
			_VirtualDom_diffHelp(x.k, y.k, subPatches, 0);
			subPatches.length > 0 && _VirtualDom_pushPatch(patches, 1, index, subPatches);
			return;

		case 4:
			// gather nested taggers
			var xTaggers = x.j;
			var yTaggers = y.j;
			var nesting = false;

			var xSubNode = x.k;
			while (xSubNode.$ === 4)
			{
				nesting = true;

				typeof xTaggers !== 'object'
					? xTaggers = [xTaggers, xSubNode.j]
					: xTaggers.push(xSubNode.j);

				xSubNode = xSubNode.k;
			}

			var ySubNode = y.k;
			while (ySubNode.$ === 4)
			{
				nesting = true;

				typeof yTaggers !== 'object'
					? yTaggers = [yTaggers, ySubNode.j]
					: yTaggers.push(ySubNode.j);

				ySubNode = ySubNode.k;
			}

			// Just bail if different numbers of taggers. This implies the
			// structure of the virtual DOM has changed.
			if (nesting && xTaggers.length !== yTaggers.length)
			{
				_VirtualDom_pushPatch(patches, 0, index, y);
				return;
			}

			// check if taggers are "the same"
			if (nesting ? !_VirtualDom_pairwiseRefEqual(xTaggers, yTaggers) : xTaggers !== yTaggers)
			{
				_VirtualDom_pushPatch(patches, 2, index, yTaggers);
			}

			// diff everything below the taggers
			_VirtualDom_diffHelp(xSubNode, ySubNode, patches, index + 1);
			return;

		case 0:
			if (x.a !== y.a)
			{
				_VirtualDom_pushPatch(patches, 3, index, y.a);
			}
			return;

		case 1:
			_VirtualDom_diffNodes(x, y, patches, index, _VirtualDom_diffKids);
			return;

		case 2:
			_VirtualDom_diffNodes(x, y, patches, index, _VirtualDom_diffKeyedKids);
			return;

		case 3:
			if (x.h !== y.h)
			{
				_VirtualDom_pushPatch(patches, 0, index, y);
				return;
			}

			var factsDiff = _VirtualDom_diffFacts(x.d, y.d);
			factsDiff && _VirtualDom_pushPatch(patches, 4, index, factsDiff);

			var patch = y.i(x.g, y.g);
			patch && _VirtualDom_pushPatch(patches, 5, index, patch);

			return;
	}
}

// assumes the incoming arrays are the same length
function _VirtualDom_pairwiseRefEqual(as, bs)
{
	for (var i = 0; i < as.length; i++)
	{
		if (as[i] !== bs[i])
		{
			return false;
		}
	}

	return true;
}

function _VirtualDom_diffNodes(x, y, patches, index, diffKids)
{
	// Bail if obvious indicators have changed. Implies more serious
	// structural changes such that it's not worth it to diff.
	if (x.c !== y.c || x.f !== y.f)
	{
		_VirtualDom_pushPatch(patches, 0, index, y);
		return;
	}

	var factsDiff = _VirtualDom_diffFacts(x.d, y.d);
	factsDiff && _VirtualDom_pushPatch(patches, 4, index, factsDiff);

	diffKids(x, y, patches, index);
}



// DIFF FACTS


// TODO Instead of creating a new diff object, it's possible to just test if
// there *is* a diff. During the actual patch, do the diff again and make the
// modifications directly. This way, there's no new allocations. Worth it?
function _VirtualDom_diffFacts(x, y, category)
{
	var diff;

	// look for changes and removals
	for (var xKey in x)
	{
		if (xKey === 'a1' || xKey === 'a0' || xKey === 'a3' || xKey === 'a4')
		{
			var subDiff = _VirtualDom_diffFacts(x[xKey], y[xKey] || {}, xKey);
			if (subDiff)
			{
				diff = diff || {};
				diff[xKey] = subDiff;
			}
			continue;
		}

		// remove if not in the new facts
		if (!(xKey in y))
		{
			diff = diff || {};
			diff[xKey] =
				!category
					? (typeof x[xKey] === 'string' ? '' : null)
					:
				(category === 'a1')
					? ''
					:
				(category === 'a0' || category === 'a3')
					? undefined
					:
				{ f: x[xKey].f, o: undefined };

			continue;
		}

		var xValue = x[xKey];
		var yValue = y[xKey];

		// reference equal, so don't worry about it
		if (xValue === yValue && xKey !== 'value' && xKey !== 'checked'
			|| category === 'a0' && _VirtualDom_equalEvents(xValue, yValue))
		{
			continue;
		}

		diff = diff || {};
		diff[xKey] = yValue;
	}

	// add new stuff
	for (var yKey in y)
	{
		if (!(yKey in x))
		{
			diff = diff || {};
			diff[yKey] = y[yKey];
		}
	}

	return diff;
}



// DIFF KIDS


function _VirtualDom_diffKids(xParent, yParent, patches, index)
{
	var xKids = xParent.e;
	var yKids = yParent.e;

	var xLen = xKids.length;
	var yLen = yKids.length;

	// FIGURE OUT IF THERE ARE INSERTS OR REMOVALS

	if (xLen > yLen)
	{
		_VirtualDom_pushPatch(patches, 6, index, {
			v: yLen,
			i: xLen - yLen
		});
	}
	else if (xLen < yLen)
	{
		_VirtualDom_pushPatch(patches, 7, index, {
			v: xLen,
			e: yKids
		});
	}

	// PAIRWISE DIFF EVERYTHING ELSE

	for (var minLen = xLen < yLen ? xLen : yLen, i = 0; i < minLen; i++)
	{
		var xKid = xKids[i];
		_VirtualDom_diffHelp(xKid, yKids[i], patches, ++index);
		index += xKid.b || 0;
	}
}



// KEYED DIFF


function _VirtualDom_diffKeyedKids(xParent, yParent, patches, rootIndex)
{
	var localPatches = [];

	var changes = {}; // Dict String Entry
	var inserts = []; // Array { index : Int, entry : Entry }
	// type Entry = { tag : String, vnode : VNode, index : Int, data : _ }

	var xKids = xParent.e;
	var yKids = yParent.e;
	var xLen = xKids.length;
	var yLen = yKids.length;
	var xIndex = 0;
	var yIndex = 0;

	var index = rootIndex;

	while (xIndex < xLen && yIndex < yLen)
	{
		var x = xKids[xIndex];
		var y = yKids[yIndex];

		var xKey = x.a;
		var yKey = y.a;
		var xNode = x.b;
		var yNode = y.b;

		var newMatch = undefined;
		var oldMatch = undefined;

		// check if keys match

		if (xKey === yKey)
		{
			index++;
			_VirtualDom_diffHelp(xNode, yNode, localPatches, index);
			index += xNode.b || 0;

			xIndex++;
			yIndex++;
			continue;
		}

		// look ahead 1 to detect insertions and removals.

		var xNext = xKids[xIndex + 1];
		var yNext = yKids[yIndex + 1];

		if (xNext)
		{
			var xNextKey = xNext.a;
			var xNextNode = xNext.b;
			oldMatch = yKey === xNextKey;
		}

		if (yNext)
		{
			var yNextKey = yNext.a;
			var yNextNode = yNext.b;
			newMatch = xKey === yNextKey;
		}


		// swap x and y
		if (newMatch && oldMatch)
		{
			index++;
			_VirtualDom_diffHelp(xNode, yNextNode, localPatches, index);
			_VirtualDom_insertNode(changes, localPatches, xKey, yNode, yIndex, inserts);
			index += xNode.b || 0;

			index++;
			_VirtualDom_removeNode(changes, localPatches, xKey, xNextNode, index);
			index += xNextNode.b || 0;

			xIndex += 2;
			yIndex += 2;
			continue;
		}

		// insert y
		if (newMatch)
		{
			index++;
			_VirtualDom_insertNode(changes, localPatches, yKey, yNode, yIndex, inserts);
			_VirtualDom_diffHelp(xNode, yNextNode, localPatches, index);
			index += xNode.b || 0;

			xIndex += 1;
			yIndex += 2;
			continue;
		}

		// remove x
		if (oldMatch)
		{
			index++;
			_VirtualDom_removeNode(changes, localPatches, xKey, xNode, index);
			index += xNode.b || 0;

			index++;
			_VirtualDom_diffHelp(xNextNode, yNode, localPatches, index);
			index += xNextNode.b || 0;

			xIndex += 2;
			yIndex += 1;
			continue;
		}

		// remove x, insert y
		if (xNext && xNextKey === yNextKey)
		{
			index++;
			_VirtualDom_removeNode(changes, localPatches, xKey, xNode, index);
			_VirtualDom_insertNode(changes, localPatches, yKey, yNode, yIndex, inserts);
			index += xNode.b || 0;

			index++;
			_VirtualDom_diffHelp(xNextNode, yNextNode, localPatches, index);
			index += xNextNode.b || 0;

			xIndex += 2;
			yIndex += 2;
			continue;
		}

		break;
	}

	// eat up any remaining nodes with removeNode and insertNode

	while (xIndex < xLen)
	{
		index++;
		var x = xKids[xIndex];
		var xNode = x.b;
		_VirtualDom_removeNode(changes, localPatches, x.a, xNode, index);
		index += xNode.b || 0;
		xIndex++;
	}

	while (yIndex < yLen)
	{
		var endInserts = endInserts || [];
		var y = yKids[yIndex];
		_VirtualDom_insertNode(changes, localPatches, y.a, y.b, undefined, endInserts);
		yIndex++;
	}

	if (localPatches.length > 0 || inserts.length > 0 || endInserts)
	{
		_VirtualDom_pushPatch(patches, 8, rootIndex, {
			w: localPatches,
			x: inserts,
			y: endInserts
		});
	}
}



// CHANGES FROM KEYED DIFF


var _VirtualDom_POSTFIX = '_elmW6BL';


function _VirtualDom_insertNode(changes, localPatches, key, vnode, yIndex, inserts)
{
	var entry = changes[key];

	// never seen this key before
	if (!entry)
	{
		entry = {
			c: 0,
			z: vnode,
			r: yIndex,
			s: undefined
		};

		inserts.push({ r: yIndex, A: entry });
		changes[key] = entry;

		return;
	}

	// this key was removed earlier, a match!
	if (entry.c === 1)
	{
		inserts.push({ r: yIndex, A: entry });

		entry.c = 2;
		var subPatches = [];
		_VirtualDom_diffHelp(entry.z, vnode, subPatches, entry.r);
		entry.r = yIndex;
		entry.s.s = {
			w: subPatches,
			A: entry
		};

		return;
	}

	// this key has already been inserted or moved, a duplicate!
	_VirtualDom_insertNode(changes, localPatches, key + _VirtualDom_POSTFIX, vnode, yIndex, inserts);
}


function _VirtualDom_removeNode(changes, localPatches, key, vnode, index)
{
	var entry = changes[key];

	// never seen this key before
	if (!entry)
	{
		var patch = _VirtualDom_pushPatch(localPatches, 9, index, undefined);

		changes[key] = {
			c: 1,
			z: vnode,
			r: index,
			s: patch
		};

		return;
	}

	// this key was inserted earlier, a match!
	if (entry.c === 0)
	{
		entry.c = 2;
		var subPatches = [];
		_VirtualDom_diffHelp(vnode, entry.z, subPatches, index);

		_VirtualDom_pushPatch(localPatches, 9, index, {
			w: subPatches,
			A: entry
		});

		return;
	}

	// this key has already been removed or moved, a duplicate!
	_VirtualDom_removeNode(changes, localPatches, key + _VirtualDom_POSTFIX, vnode, index);
}



// ADD DOM NODES
//
// Each DOM node has an "index" assigned in order of traversal. It is important
// to minimize our crawl over the actual DOM, so these indexes (along with the
// descendantsCount of virtual nodes) let us skip touching entire subtrees of
// the DOM if we know there are no patches there.


function _VirtualDom_addDomNodes(domNode, vNode, patches, eventNode)
{
	_VirtualDom_addDomNodesHelp(domNode, vNode, patches, 0, 0, vNode.b, eventNode);
}


// assumes `patches` is non-empty and indexes increase monotonically.
function _VirtualDom_addDomNodesHelp(domNode, vNode, patches, i, low, high, eventNode)
{
	var patch = patches[i];
	var index = patch.r;

	while (index === low)
	{
		var patchType = patch.$;

		if (patchType === 1)
		{
			_VirtualDom_addDomNodes(domNode, vNode.k, patch.s, eventNode);
		}
		else if (patchType === 8)
		{
			patch.t = domNode;
			patch.u = eventNode;

			var subPatches = patch.s.w;
			if (subPatches.length > 0)
			{
				_VirtualDom_addDomNodesHelp(domNode, vNode, subPatches, 0, low, high, eventNode);
			}
		}
		else if (patchType === 9)
		{
			patch.t = domNode;
			patch.u = eventNode;

			var data = patch.s;
			if (data)
			{
				data.A.s = domNode;
				var subPatches = data.w;
				if (subPatches.length > 0)
				{
					_VirtualDom_addDomNodesHelp(domNode, vNode, subPatches, 0, low, high, eventNode);
				}
			}
		}
		else
		{
			patch.t = domNode;
			patch.u = eventNode;
		}

		i++;

		if (!(patch = patches[i]) || (index = patch.r) > high)
		{
			return i;
		}
	}

	var tag = vNode.$;

	if (tag === 4)
	{
		var subNode = vNode.k;

		while (subNode.$ === 4)
		{
			subNode = subNode.k;
		}

		return _VirtualDom_addDomNodesHelp(domNode, subNode, patches, i, low + 1, high, domNode.elm_event_node_ref);
	}

	// tag must be 1 or 2 at this point

	var vKids = vNode.e;
	var childNodes = domNode.childNodes;
	for (var j = 0; j < vKids.length; j++)
	{
		low++;
		var vKid = tag === 1 ? vKids[j] : vKids[j].b;
		var nextLow = low + (vKid.b || 0);
		if (low <= index && index <= nextLow)
		{
			i = _VirtualDom_addDomNodesHelp(childNodes[j], vKid, patches, i, low, nextLow, eventNode);
			if (!(patch = patches[i]) || (index = patch.r) > high)
			{
				return i;
			}
		}
		low = nextLow;
	}
	return i;
}



// APPLY PATCHES


function _VirtualDom_applyPatches(rootDomNode, oldVirtualNode, patches, eventNode)
{
	if (patches.length === 0)
	{
		return rootDomNode;
	}

	_VirtualDom_addDomNodes(rootDomNode, oldVirtualNode, patches, eventNode);
	return _VirtualDom_applyPatchesHelp(rootDomNode, patches);
}

function _VirtualDom_applyPatchesHelp(rootDomNode, patches)
{
	for (var i = 0; i < patches.length; i++)
	{
		var patch = patches[i];
		var localDomNode = patch.t
		var newNode = _VirtualDom_applyPatch(localDomNode, patch);
		if (localDomNode === rootDomNode)
		{
			rootDomNode = newNode;
		}
	}
	return rootDomNode;
}

function _VirtualDom_applyPatch(domNode, patch)
{
	switch (patch.$)
	{
		case 0:
			return _VirtualDom_applyPatchRedraw(domNode, patch.s, patch.u);

		case 4:
			_VirtualDom_applyFacts(domNode, patch.u, patch.s);
			return domNode;

		case 3:
			domNode.replaceData(0, domNode.length, patch.s);
			return domNode;

		case 1:
			return _VirtualDom_applyPatchesHelp(domNode, patch.s);

		case 2:
			if (domNode.elm_event_node_ref)
			{
				domNode.elm_event_node_ref.j = patch.s;
			}
			else
			{
				domNode.elm_event_node_ref = { j: patch.s, p: patch.u };
			}
			return domNode;

		case 6:
			var data = patch.s;
			for (var i = 0; i < data.i; i++)
			{
				domNode.removeChild(domNode.childNodes[data.v]);
			}
			return domNode;

		case 7:
			var data = patch.s;
			var kids = data.e;
			var i = data.v;
			var theEnd = domNode.childNodes[i];
			for (; i < kids.length; i++)
			{
				domNode.insertBefore(_VirtualDom_render(kids[i], patch.u), theEnd);
			}
			return domNode;

		case 9:
			var data = patch.s;
			if (!data)
			{
				domNode.parentNode.removeChild(domNode);
				return domNode;
			}
			var entry = data.A;
			if (typeof entry.r !== 'undefined')
			{
				domNode.parentNode.removeChild(domNode);
			}
			entry.s = _VirtualDom_applyPatchesHelp(domNode, data.w);
			return domNode;

		case 8:
			return _VirtualDom_applyPatchReorder(domNode, patch);

		case 5:
			return patch.s(domNode);

		default:
			_Debug_crash(10); // 'Ran into an unknown patch!'
	}
}


function _VirtualDom_applyPatchRedraw(domNode, vNode, eventNode)
{
	var parentNode = domNode.parentNode;
	var newNode = _VirtualDom_render(vNode, eventNode);

	if (!newNode.elm_event_node_ref)
	{
		newNode.elm_event_node_ref = domNode.elm_event_node_ref;
	}

	if (parentNode && newNode !== domNode)
	{
		parentNode.replaceChild(newNode, domNode);
	}
	return newNode;
}


function _VirtualDom_applyPatchReorder(domNode, patch)
{
	var data = patch.s;

	// remove end inserts
	var frag = _VirtualDom_applyPatchReorderEndInsertsHelp(data.y, patch);

	// removals
	domNode = _VirtualDom_applyPatchesHelp(domNode, data.w);

	// inserts
	var inserts = data.x;
	for (var i = 0; i < inserts.length; i++)
	{
		var insert = inserts[i];
		var entry = insert.A;
		var node = entry.c === 2
			? entry.s
			: _VirtualDom_render(entry.z, patch.u);
		domNode.insertBefore(node, domNode.childNodes[insert.r]);
	}

	// add end inserts
	if (frag)
	{
		_VirtualDom_appendChild(domNode, frag);
	}

	return domNode;
}


function _VirtualDom_applyPatchReorderEndInsertsHelp(endInserts, patch)
{
	if (!endInserts)
	{
		return;
	}

	var frag = _VirtualDom_doc.createDocumentFragment();
	for (var i = 0; i < endInserts.length; i++)
	{
		var insert = endInserts[i];
		var entry = insert.A;
		_VirtualDom_appendChild(frag, entry.c === 2
			? entry.s
			: _VirtualDom_render(entry.z, patch.u)
		);
	}
	return frag;
}


function _VirtualDom_virtualize(node)
{
	// TEXT NODES

	if (node.nodeType === 3)
	{
		return _VirtualDom_text(node.textContent);
	}


	// WEIRD NODES

	if (node.nodeType !== 1)
	{
		return _VirtualDom_text('');
	}


	// ELEMENT NODES

	var attrList = _List_Nil;
	var attrs = node.attributes;
	for (var i = attrs.length; i--; )
	{
		var attr = attrs[i];
		var name = attr.name;
		var value = attr.value;
		attrList = _List_Cons( A2(_VirtualDom_attribute, name, value), attrList );
	}

	var tag = node.tagName.toLowerCase();
	var kidList = _List_Nil;
	var kids = node.childNodes;

	for (var i = kids.length; i--; )
	{
		kidList = _List_Cons(_VirtualDom_virtualize(kids[i]), kidList);
	}
	return A3(_VirtualDom_node, tag, attrList, kidList);
}

function _VirtualDom_dekey(keyedNode)
{
	var keyedKids = keyedNode.e;
	var len = keyedKids.length;
	var kids = new Array(len);
	for (var i = 0; i < len; i++)
	{
		kids[i] = keyedKids[i].b;
	}

	return {
		$: 1,
		c: keyedNode.c,
		d: keyedNode.d,
		e: kids,
		f: keyedNode.f,
		b: keyedNode.b
	};
}




// ELEMENT


var _Debugger_element;

var _Browser_element = _Debugger_element || F4(function(impl, flagDecoder, debugMetadata, args)
{
	return _Platform_initialize(
		flagDecoder,
		args,
		impl.bZ,
		impl.cq,
		impl.ci,
		function(sendToApp, initialModel) {
			var view = impl.d;
			/**/
			var domNode = args['node'];
			//*/
			/**_UNUSED/
			var domNode = args && args['node'] ? args['node'] : _Debug_crash(0);
			//*/
			var currNode = _VirtualDom_virtualize(domNode);

			return _Browser_makeAnimator(initialModel, function(model)
			{
				var nextNode = view(model);
				var patches = _VirtualDom_diff(currNode, nextNode);
				domNode = _VirtualDom_applyPatches(domNode, currNode, patches, sendToApp);
				currNode = nextNode;
			});
		}
	);
});



// DOCUMENT


var _Debugger_document;

var _Browser_document = _Debugger_document || F4(function(impl, flagDecoder, debugMetadata, args)
{
	return _Platform_initialize(
		flagDecoder,
		args,
		impl.bZ,
		impl.cq,
		impl.ci,
		function(sendToApp, initialModel) {
			var divertHrefToApp = impl.ax && impl.ax(sendToApp)
			var view = impl.d;
			var title = _VirtualDom_doc.title;
			var bodyNode = _VirtualDom_doc.body;
			var currNode = _VirtualDom_virtualize(bodyNode);
			return _Browser_makeAnimator(initialModel, function(model)
			{
				_VirtualDom_divertHrefToApp = divertHrefToApp;
				var doc = view(model);
				var nextNode = _VirtualDom_node('body')(_List_Nil)(doc.aG);
				var patches = _VirtualDom_diff(currNode, nextNode);
				bodyNode = _VirtualDom_applyPatches(bodyNode, currNode, patches, sendToApp);
				currNode = nextNode;
				_VirtualDom_divertHrefToApp = 0;
				(title !== doc.cm) && (_VirtualDom_doc.title = title = doc.cm);
			});
		}
	);
});



// ANIMATION


var _Browser_cancelAnimationFrame =
	typeof cancelAnimationFrame !== 'undefined'
		? cancelAnimationFrame
		: function(id) { clearTimeout(id); };

var _Browser_requestAnimationFrame =
	typeof requestAnimationFrame !== 'undefined'
		? requestAnimationFrame
		: function(callback) { return setTimeout(callback, 1000 / 60); };


function _Browser_makeAnimator(model, draw)
{
	draw(model);

	var state = 0;

	function updateIfNeeded()
	{
		state = state === 1
			? 0
			: ( _Browser_requestAnimationFrame(updateIfNeeded), draw(model), 1 );
	}

	return function(nextModel, isSync)
	{
		model = nextModel;

		isSync
			? ( draw(model),
				state === 2 && (state = 1)
				)
			: ( state === 0 && _Browser_requestAnimationFrame(updateIfNeeded),
				state = 2
				);
	};
}



// APPLICATION


function _Browser_application(impl)
{
	var onUrlChange = impl.b4;
	var onUrlRequest = impl.b5;
	var key = function() { key.a(onUrlChange(_Browser_getUrl())); };

	return _Browser_document({
		ax: function(sendToApp)
		{
			key.a = sendToApp;
			_Browser_window.addEventListener('popstate', key);
			_Browser_window.navigator.userAgent.indexOf('Trident') < 0 || _Browser_window.addEventListener('hashchange', key);

			return F2(function(domNode, event)
			{
				if (!event.ctrlKey && !event.metaKey && !event.shiftKey && event.button < 1 && !domNode.target && !domNode.hasAttribute('download'))
				{
					event.preventDefault();
					var href = domNode.href;
					var curr = _Browser_getUrl();
					var next = $elm$url$Url$fromString(href).a;
					sendToApp(onUrlRequest(
						(next
							&& curr.ba === next.ba
							&& curr.aT === next.aT
							&& curr.a6.a === next.a6.a
						)
							? $elm$browser$Browser$Internal(next)
							: $elm$browser$Browser$External(href)
					));
				}
			});
		},
		bZ: function(flags)
		{
			return A3(impl.bZ, flags, _Browser_getUrl(), key);
		},
		d: impl.d,
		cq: impl.cq,
		ci: impl.ci
	});
}

function _Browser_getUrl()
{
	return $elm$url$Url$fromString(_VirtualDom_doc.location.href).a || _Debug_crash(1);
}

var _Browser_go = F2(function(key, n)
{
	return A2($elm$core$Task$perform, $elm$core$Basics$never, _Scheduler_binding(function() {
		n && history.go(n);
		key();
	}));
});

var _Browser_pushUrl = F2(function(key, url)
{
	return A2($elm$core$Task$perform, $elm$core$Basics$never, _Scheduler_binding(function() {
		history.pushState({}, '', url);
		key();
	}));
});

var _Browser_replaceUrl = F2(function(key, url)
{
	return A2($elm$core$Task$perform, $elm$core$Basics$never, _Scheduler_binding(function() {
		history.replaceState({}, '', url);
		key();
	}));
});



// GLOBAL EVENTS


var _Browser_fakeNode = { addEventListener: function() {}, removeEventListener: function() {} };
var _Browser_doc = typeof document !== 'undefined' ? document : _Browser_fakeNode;
var _Browser_window = typeof window !== 'undefined' ? window : _Browser_fakeNode;

var _Browser_on = F3(function(node, eventName, sendToSelf)
{
	return _Scheduler_spawn(_Scheduler_binding(function(callback)
	{
		function handler(event)	{ _Scheduler_rawSpawn(sendToSelf(event)); }
		node.addEventListener(eventName, handler, _VirtualDom_passiveSupported && { passive: true });
		return function() { node.removeEventListener(eventName, handler); };
	}));
});

var _Browser_decodeEvent = F2(function(decoder, event)
{
	var result = _Json_runHelp(decoder, event);
	return $elm$core$Result$isOk(result) ? $elm$core$Maybe$Just(result.a) : $elm$core$Maybe$Nothing;
});



// PAGE VISIBILITY


function _Browser_visibilityInfo()
{
	return (typeof _VirtualDom_doc.hidden !== 'undefined')
		? { s: 'hidden', bJ: 'visibilitychange' }
		:
	(typeof _VirtualDom_doc.mozHidden !== 'undefined')
		? { s: 'mozHidden', bJ: 'mozvisibilitychange' }
		:
	(typeof _VirtualDom_doc.msHidden !== 'undefined')
		? { s: 'msHidden', bJ: 'msvisibilitychange' }
		:
	(typeof _VirtualDom_doc.webkitHidden !== 'undefined')
		? { s: 'webkitHidden', bJ: 'webkitvisibilitychange' }
		: { s: 'hidden', bJ: 'visibilitychange' };
}



// ANIMATION FRAMES


function _Browser_rAF()
{
	return _Scheduler_binding(function(callback)
	{
		var id = _Browser_requestAnimationFrame(function() {
			callback(_Scheduler_succeed(Date.now()));
		});

		return function() {
			_Browser_cancelAnimationFrame(id);
		};
	});
}


function _Browser_now()
{
	return _Scheduler_binding(function(callback)
	{
		callback(_Scheduler_succeed(Date.now()));
	});
}



// DOM STUFF


function _Browser_withNode(id, doStuff)
{
	return _Scheduler_binding(function(callback)
	{
		_Browser_requestAnimationFrame(function() {
			var node = document.getElementById(id);
			callback(node
				? _Scheduler_succeed(doStuff(node))
				: _Scheduler_fail($elm$browser$Browser$Dom$NotFound(id))
			);
		});
	});
}


function _Browser_withWindow(doStuff)
{
	return _Scheduler_binding(function(callback)
	{
		_Browser_requestAnimationFrame(function() {
			callback(_Scheduler_succeed(doStuff()));
		});
	});
}


// FOCUS and BLUR


var _Browser_call = F2(function(functionName, id)
{
	return _Browser_withNode(id, function(node) {
		node[functionName]();
		return _Utils_Tuple0;
	});
});



// WINDOW VIEWPORT


function _Browser_getViewport()
{
	return {
		bj: _Browser_getScene(),
		bz: {
			bB: _Browser_window.pageXOffset,
			bC: _Browser_window.pageYOffset,
			bA: _Browser_doc.documentElement.clientWidth,
			aR: _Browser_doc.documentElement.clientHeight
		}
	};
}

function _Browser_getScene()
{
	var body = _Browser_doc.body;
	var elem = _Browser_doc.documentElement;
	return {
		bA: Math.max(body.scrollWidth, body.offsetWidth, elem.scrollWidth, elem.offsetWidth, elem.clientWidth),
		aR: Math.max(body.scrollHeight, body.offsetHeight, elem.scrollHeight, elem.offsetHeight, elem.clientHeight)
	};
}

var _Browser_setViewport = F2(function(x, y)
{
	return _Browser_withWindow(function()
	{
		_Browser_window.scroll(x, y);
		return _Utils_Tuple0;
	});
});



// ELEMENT VIEWPORT


function _Browser_getViewportOf(id)
{
	return _Browser_withNode(id, function(node)
	{
		return {
			bj: {
				bA: node.scrollWidth,
				aR: node.scrollHeight
			},
			bz: {
				bB: node.scrollLeft,
				bC: node.scrollTop,
				bA: node.clientWidth,
				aR: node.clientHeight
			}
		};
	});
}


var _Browser_setViewportOf = F3(function(id, x, y)
{
	return _Browser_withNode(id, function(node)
	{
		node.scrollLeft = x;
		node.scrollTop = y;
		return _Utils_Tuple0;
	});
});



// ELEMENT


function _Browser_getElement(id)
{
	return _Browser_withNode(id, function(node)
	{
		var rect = node.getBoundingClientRect();
		var x = _Browser_window.pageXOffset;
		var y = _Browser_window.pageYOffset;
		return {
			bj: _Browser_getScene(),
			bz: {
				bB: x,
				bC: y,
				bA: _Browser_doc.documentElement.clientWidth,
				aR: _Browser_doc.documentElement.clientHeight
			},
			bT: {
				bB: x + rect.left,
				bC: y + rect.top,
				bA: rect.width,
				aR: rect.height
			}
		};
	});
}



// LOAD and RELOAD


function _Browser_reload(skipCache)
{
	return A2($elm$core$Task$perform, $elm$core$Basics$never, _Scheduler_binding(function(callback)
	{
		_VirtualDom_doc.location.reload(skipCache);
	}));
}

function _Browser_load(url)
{
	return A2($elm$core$Task$perform, $elm$core$Basics$never, _Scheduler_binding(function(callback)
	{
		try
		{
			_Browser_window.location = url;
		}
		catch(err)
		{
			// Only Firefox can throw a NS_ERROR_MALFORMED_URI exception here.
			// Other browsers reload the page, so let's be consistent about that.
			_VirtualDom_doc.location.reload(false);
		}
	}));
}



// SEND REQUEST

var _Http_toTask = F3(function(router, toTask, request)
{
	return _Scheduler_binding(function(callback)
	{
		function done(response) {
			callback(toTask(request.ao.a(response)));
		}

		var xhr = new XMLHttpRequest();
		xhr.addEventListener('error', function() { done($elm$http$Http$NetworkError_); });
		xhr.addEventListener('timeout', function() { done($elm$http$Http$Timeout_); });
		xhr.addEventListener('load', function() { done(_Http_toResponse(request.ao.b, xhr)); });
		$elm$core$Maybe$isJust(request.cp) && _Http_track(router, xhr, request.cp.a);

		try {
			xhr.open(request.b1, request.aC, true);
		} catch (e) {
			return done($elm$http$Http$BadUrl_(request.aC));
		}

		_Http_configureRequest(xhr, request);

		request.aG.a && xhr.setRequestHeader('Content-Type', request.aG.a);
		xhr.send(request.aG.b);

		return function() { xhr.c = true; xhr.abort(); };
	});
});


// CONFIGURE

function _Http_configureRequest(xhr, request)
{
	for (var headers = request.bW; headers.b; headers = headers.b) // WHILE_CONS
	{
		xhr.setRequestHeader(headers.a.a, headers.a.b);
	}
	xhr.timeout = request.cl.a || 0;
	xhr.responseType = request.ao.d;
	xhr.withCredentials = request.bF;
}


// RESPONSES

function _Http_toResponse(toBody, xhr)
{
	return A2(
		200 <= xhr.status && xhr.status < 300 ? $elm$http$Http$GoodStatus_ : $elm$http$Http$BadStatus_,
		_Http_toMetadata(xhr),
		toBody(xhr.response)
	);
}


// METADATA

function _Http_toMetadata(xhr)
{
	return {
		aC: xhr.responseURL,
		cg: xhr.status,
		ch: xhr.statusText,
		bW: _Http_parseHeaders(xhr.getAllResponseHeaders())
	};
}


// HEADERS

function _Http_parseHeaders(rawHeaders)
{
	if (!rawHeaders)
	{
		return $elm$core$Dict$empty;
	}

	var headers = $elm$core$Dict$empty;
	var headerPairs = rawHeaders.split('\r\n');
	for (var i = headerPairs.length; i--; )
	{
		var headerPair = headerPairs[i];
		var index = headerPair.indexOf(': ');
		if (index > 0)
		{
			var key = headerPair.substring(0, index);
			var value = headerPair.substring(index + 2);

			headers = A3($elm$core$Dict$update, key, function(oldValue) {
				return $elm$core$Maybe$Just($elm$core$Maybe$isJust(oldValue)
					? value + ', ' + oldValue.a
					: value
				);
			}, headers);
		}
	}
	return headers;
}


// EXPECT

var _Http_expect = F3(function(type, toBody, toValue)
{
	return {
		$: 0,
		d: type,
		b: toBody,
		a: toValue
	};
});

var _Http_mapExpect = F2(function(func, expect)
{
	return {
		$: 0,
		d: expect.d,
		b: expect.b,
		a: function(x) { return func(expect.a(x)); }
	};
});

function _Http_toDataView(arrayBuffer)
{
	return new DataView(arrayBuffer);
}


// BODY and PARTS

var _Http_emptyBody = { $: 0 };
var _Http_pair = F2(function(a, b) { return { $: 0, a: a, b: b }; });

function _Http_toFormData(parts)
{
	for (var formData = new FormData(); parts.b; parts = parts.b) // WHILE_CONS
	{
		var part = parts.a;
		formData.append(part.a, part.b);
	}
	return formData;
}

var _Http_bytesToBlob = F2(function(mime, bytes)
{
	return new Blob([bytes], { type: mime });
});


// PROGRESS

function _Http_track(router, xhr, tracker)
{
	// TODO check out lengthComputable on loadstart event

	xhr.upload.addEventListener('progress', function(event) {
		if (xhr.c) { return; }
		_Scheduler_rawSpawn(A2($elm$core$Platform$sendToSelf, router, _Utils_Tuple2(tracker, $elm$http$Http$Sending({
			cd: event.loaded,
			Q: event.total
		}))));
	});
	xhr.addEventListener('progress', function(event) {
		if (xhr.c) { return; }
		_Scheduler_rawSpawn(A2($elm$core$Platform$sendToSelf, router, _Utils_Tuple2(tracker, $elm$http$Http$Receiving({
			cb: event.loaded,
			Q: event.lengthComputable ? $elm$core$Maybe$Just(event.total) : $elm$core$Maybe$Nothing
		}))));
	});
}var $elm$core$Basics$EQ = 1;
var $elm$core$Basics$GT = 2;
var $elm$core$Basics$LT = 0;
var $elm$core$List$cons = _List_cons;
var $elm$core$Dict$foldr = F3(
	function (func, acc, t) {
		foldr:
		while (true) {
			if (t.$ === -2) {
				return acc;
			} else {
				var key = t.b;
				var value = t.c;
				var left = t.d;
				var right = t.e;
				var $temp$func = func,
					$temp$acc = A3(
					func,
					key,
					value,
					A3($elm$core$Dict$foldr, func, acc, right)),
					$temp$t = left;
				func = $temp$func;
				acc = $temp$acc;
				t = $temp$t;
				continue foldr;
			}
		}
	});
var $elm$core$Dict$toList = function (dict) {
	return A3(
		$elm$core$Dict$foldr,
		F3(
			function (key, value, list) {
				return A2(
					$elm$core$List$cons,
					_Utils_Tuple2(key, value),
					list);
			}),
		_List_Nil,
		dict);
};
var $elm$core$Dict$keys = function (dict) {
	return A3(
		$elm$core$Dict$foldr,
		F3(
			function (key, value, keyList) {
				return A2($elm$core$List$cons, key, keyList);
			}),
		_List_Nil,
		dict);
};
var $elm$core$Set$toList = function (_v0) {
	var dict = _v0;
	return $elm$core$Dict$keys(dict);
};
var $elm$core$Elm$JsArray$foldr = _JsArray_foldr;
var $elm$core$Array$foldr = F3(
	function (func, baseCase, _v0) {
		var tree = _v0.c;
		var tail = _v0.d;
		var helper = F2(
			function (node, acc) {
				if (!node.$) {
					var subTree = node.a;
					return A3($elm$core$Elm$JsArray$foldr, helper, acc, subTree);
				} else {
					var values = node.a;
					return A3($elm$core$Elm$JsArray$foldr, func, acc, values);
				}
			});
		return A3(
			$elm$core$Elm$JsArray$foldr,
			helper,
			A3($elm$core$Elm$JsArray$foldr, func, baseCase, tail),
			tree);
	});
var $elm$core$Array$toList = function (array) {
	return A3($elm$core$Array$foldr, $elm$core$List$cons, _List_Nil, array);
};
var $elm$core$Result$Err = function (a) {
	return {$: 1, a: a};
};
var $elm$json$Json$Decode$Failure = F2(
	function (a, b) {
		return {$: 3, a: a, b: b};
	});
var $elm$json$Json$Decode$Field = F2(
	function (a, b) {
		return {$: 0, a: a, b: b};
	});
var $elm$json$Json$Decode$Index = F2(
	function (a, b) {
		return {$: 1, a: a, b: b};
	});
var $elm$core$Result$Ok = function (a) {
	return {$: 0, a: a};
};
var $elm$json$Json$Decode$OneOf = function (a) {
	return {$: 2, a: a};
};
var $elm$core$Basics$False = 1;
var $elm$core$Basics$add = _Basics_add;
var $elm$core$Maybe$Just = function (a) {
	return {$: 0, a: a};
};
var $elm$core$Maybe$Nothing = {$: 1};
var $elm$core$String$all = _String_all;
var $elm$core$Basics$and = _Basics_and;
var $elm$core$Basics$append = _Utils_append;
var $elm$json$Json$Encode$encode = _Json_encode;
var $elm$core$String$fromInt = _String_fromNumber;
var $elm$core$String$join = F2(
	function (sep, chunks) {
		return A2(
			_String_join,
			sep,
			_List_toArray(chunks));
	});
var $elm$core$String$split = F2(
	function (sep, string) {
		return _List_fromArray(
			A2(_String_split, sep, string));
	});
var $elm$json$Json$Decode$indent = function (str) {
	return A2(
		$elm$core$String$join,
		'\u000A    ',
		A2($elm$core$String$split, '\u000A', str));
};
var $elm$core$List$foldl = F3(
	function (func, acc, list) {
		foldl:
		while (true) {
			if (!list.b) {
				return acc;
			} else {
				var x = list.a;
				var xs = list.b;
				var $temp$func = func,
					$temp$acc = A2(func, x, acc),
					$temp$list = xs;
				func = $temp$func;
				acc = $temp$acc;
				list = $temp$list;
				continue foldl;
			}
		}
	});
var $elm$core$List$length = function (xs) {
	return A3(
		$elm$core$List$foldl,
		F2(
			function (_v0, i) {
				return i + 1;
			}),
		0,
		xs);
};
var $elm$core$List$map2 = _List_map2;
var $elm$core$Basics$le = _Utils_le;
var $elm$core$Basics$sub = _Basics_sub;
var $elm$core$List$rangeHelp = F3(
	function (lo, hi, list) {
		rangeHelp:
		while (true) {
			if (_Utils_cmp(lo, hi) < 1) {
				var $temp$lo = lo,
					$temp$hi = hi - 1,
					$temp$list = A2($elm$core$List$cons, hi, list);
				lo = $temp$lo;
				hi = $temp$hi;
				list = $temp$list;
				continue rangeHelp;
			} else {
				return list;
			}
		}
	});
var $elm$core$List$range = F2(
	function (lo, hi) {
		return A3($elm$core$List$rangeHelp, lo, hi, _List_Nil);
	});
var $elm$core$List$indexedMap = F2(
	function (f, xs) {
		return A3(
			$elm$core$List$map2,
			f,
			A2(
				$elm$core$List$range,
				0,
				$elm$core$List$length(xs) - 1),
			xs);
	});
var $elm$core$Char$toCode = _Char_toCode;
var $elm$core$Char$isLower = function (_char) {
	var code = $elm$core$Char$toCode(_char);
	return (97 <= code) && (code <= 122);
};
var $elm$core$Char$isUpper = function (_char) {
	var code = $elm$core$Char$toCode(_char);
	return (code <= 90) && (65 <= code);
};
var $elm$core$Basics$or = _Basics_or;
var $elm$core$Char$isAlpha = function (_char) {
	return $elm$core$Char$isLower(_char) || $elm$core$Char$isUpper(_char);
};
var $elm$core$Char$isDigit = function (_char) {
	var code = $elm$core$Char$toCode(_char);
	return (code <= 57) && (48 <= code);
};
var $elm$core$Char$isAlphaNum = function (_char) {
	return $elm$core$Char$isLower(_char) || ($elm$core$Char$isUpper(_char) || $elm$core$Char$isDigit(_char));
};
var $elm$core$List$reverse = function (list) {
	return A3($elm$core$List$foldl, $elm$core$List$cons, _List_Nil, list);
};
var $elm$core$String$uncons = _String_uncons;
var $elm$json$Json$Decode$errorOneOf = F2(
	function (i, error) {
		return '\u000A\u000A(' + ($elm$core$String$fromInt(i + 1) + (') ' + $elm$json$Json$Decode$indent(
			$elm$json$Json$Decode$errorToString(error))));
	});
var $elm$json$Json$Decode$errorToString = function (error) {
	return A2($elm$json$Json$Decode$errorToStringHelp, error, _List_Nil);
};
var $elm$json$Json$Decode$errorToStringHelp = F2(
	function (error, context) {
		errorToStringHelp:
		while (true) {
			switch (error.$) {
				case 0:
					var f = error.a;
					var err = error.b;
					var isSimple = function () {
						var _v1 = $elm$core$String$uncons(f);
						if (_v1.$ === 1) {
							return false;
						} else {
							var _v2 = _v1.a;
							var _char = _v2.a;
							var rest = _v2.b;
							return $elm$core$Char$isAlpha(_char) && A2($elm$core$String$all, $elm$core$Char$isAlphaNum, rest);
						}
					}();
					var fieldName = isSimple ? ('.' + f) : ('[\u0027' + (f + '\u0027]'));
					var $temp$error = err,
						$temp$context = A2($elm$core$List$cons, fieldName, context);
					error = $temp$error;
					context = $temp$context;
					continue errorToStringHelp;
				case 1:
					var i = error.a;
					var err = error.b;
					var indexName = '[' + ($elm$core$String$fromInt(i) + ']');
					var $temp$error = err,
						$temp$context = A2($elm$core$List$cons, indexName, context);
					error = $temp$error;
					context = $temp$context;
					continue errorToStringHelp;
				case 2:
					var errors = error.a;
					if (!errors.b) {
						return 'Ran into a Json.Decode.oneOf with no possibilities' + function () {
							if (!context.b) {
								return '!';
							} else {
								return ' at json' + A2(
									$elm$core$String$join,
									'',
									$elm$core$List$reverse(context));
							}
						}();
					} else {
						if (!errors.b.b) {
							var err = errors.a;
							var $temp$error = err,
								$temp$context = context;
							error = $temp$error;
							context = $temp$context;
							continue errorToStringHelp;
						} else {
							var starter = function () {
								if (!context.b) {
									return 'Json.Decode.oneOf';
								} else {
									return 'The Json.Decode.oneOf at json' + A2(
										$elm$core$String$join,
										'',
										$elm$core$List$reverse(context));
								}
							}();
							var introduction = starter + (' failed in the following ' + ($elm$core$String$fromInt(
								$elm$core$List$length(errors)) + ' ways:'));
							return A2(
								$elm$core$String$join,
								'\u000A\u000A',
								A2(
									$elm$core$List$cons,
									introduction,
									A2($elm$core$List$indexedMap, $elm$json$Json$Decode$errorOneOf, errors)));
						}
					}
				default:
					var msg = error.a;
					var json = error.b;
					var introduction = function () {
						if (!context.b) {
							return 'Problem with the given value:\u000A\u000A';
						} else {
							return 'Problem with the value at json' + (A2(
								$elm$core$String$join,
								'',
								$elm$core$List$reverse(context)) + ':\u000A\u000A    ');
						}
					}();
					return introduction + ($elm$json$Json$Decode$indent(
						A2($elm$json$Json$Encode$encode, 4, json)) + ('\u000A\u000A' + msg));
			}
		}
	});
var $elm$core$Array$branchFactor = 32;
var $elm$core$Array$Array_elm_builtin = F4(
	function (a, b, c, d) {
		return {$: 0, a: a, b: b, c: c, d: d};
	});
var $elm$core$Elm$JsArray$empty = _JsArray_empty;
var $elm$core$Basics$ceiling = _Basics_ceiling;
var $elm$core$Basics$fdiv = _Basics_fdiv;
var $elm$core$Basics$logBase = F2(
	function (base, number) {
		return _Basics_log(number) / _Basics_log(base);
	});
var $elm$core$Basics$toFloat = _Basics_toFloat;
var $elm$core$Array$shiftStep = $elm$core$Basics$ceiling(
	A2($elm$core$Basics$logBase, 2, $elm$core$Array$branchFactor));
var $elm$core$Array$empty = A4($elm$core$Array$Array_elm_builtin, 0, $elm$core$Array$shiftStep, $elm$core$Elm$JsArray$empty, $elm$core$Elm$JsArray$empty);
var $elm$core$Elm$JsArray$initialize = _JsArray_initialize;
var $elm$core$Array$Leaf = function (a) {
	return {$: 1, a: a};
};
var $elm$core$Basics$apL = F2(
	function (f, x) {
		return f(x);
	});
var $elm$core$Basics$apR = F2(
	function (x, f) {
		return f(x);
	});
var $elm$core$Basics$eq = _Utils_equal;
var $elm$core$Basics$floor = _Basics_floor;
var $elm$core$Elm$JsArray$length = _JsArray_length;
var $elm$core$Basics$gt = _Utils_gt;
var $elm$core$Basics$max = F2(
	function (x, y) {
		return (_Utils_cmp(x, y) > 0) ? x : y;
	});
var $elm$core$Basics$mul = _Basics_mul;
var $elm$core$Array$SubTree = function (a) {
	return {$: 0, a: a};
};
var $elm$core$Elm$JsArray$initializeFromList = _JsArray_initializeFromList;
var $elm$core$Array$compressNodes = F2(
	function (nodes, acc) {
		compressNodes:
		while (true) {
			var _v0 = A2($elm$core$Elm$JsArray$initializeFromList, $elm$core$Array$branchFactor, nodes);
			var node = _v0.a;
			var remainingNodes = _v0.b;
			var newAcc = A2(
				$elm$core$List$cons,
				$elm$core$Array$SubTree(node),
				acc);
			if (!remainingNodes.b) {
				return $elm$core$List$reverse(newAcc);
			} else {
				var $temp$nodes = remainingNodes,
					$temp$acc = newAcc;
				nodes = $temp$nodes;
				acc = $temp$acc;
				continue compressNodes;
			}
		}
	});
var $elm$core$Tuple$first = function (_v0) {
	var x = _v0.a;
	return x;
};
var $elm$core$Array$treeFromBuilder = F2(
	function (nodeList, nodeListSize) {
		treeFromBuilder:
		while (true) {
			var newNodeSize = $elm$core$Basics$ceiling(nodeListSize / $elm$core$Array$branchFactor);
			if (newNodeSize === 1) {
				return A2($elm$core$Elm$JsArray$initializeFromList, $elm$core$Array$branchFactor, nodeList).a;
			} else {
				var $temp$nodeList = A2($elm$core$Array$compressNodes, nodeList, _List_Nil),
					$temp$nodeListSize = newNodeSize;
				nodeList = $temp$nodeList;
				nodeListSize = $temp$nodeListSize;
				continue treeFromBuilder;
			}
		}
	});
var $elm$core$Array$builderToArray = F2(
	function (reverseNodeList, builder) {
		if (!builder.e) {
			return A4(
				$elm$core$Array$Array_elm_builtin,
				$elm$core$Elm$JsArray$length(builder.g),
				$elm$core$Array$shiftStep,
				$elm$core$Elm$JsArray$empty,
				builder.g);
		} else {
			var treeLen = builder.e * $elm$core$Array$branchFactor;
			var depth = $elm$core$Basics$floor(
				A2($elm$core$Basics$logBase, $elm$core$Array$branchFactor, treeLen - 1));
			var correctNodeList = reverseNodeList ? $elm$core$List$reverse(builder.h) : builder.h;
			var tree = A2($elm$core$Array$treeFromBuilder, correctNodeList, builder.e);
			return A4(
				$elm$core$Array$Array_elm_builtin,
				$elm$core$Elm$JsArray$length(builder.g) + treeLen,
				A2($elm$core$Basics$max, 5, depth * $elm$core$Array$shiftStep),
				tree,
				builder.g);
		}
	});
var $elm$core$Basics$idiv = _Basics_idiv;
var $elm$core$Basics$lt = _Utils_lt;
var $elm$core$Array$initializeHelp = F5(
	function (fn, fromIndex, len, nodeList, tail) {
		initializeHelp:
		while (true) {
			if (fromIndex < 0) {
				return A2(
					$elm$core$Array$builderToArray,
					false,
					{h: nodeList, e: (len / $elm$core$Array$branchFactor) | 0, g: tail});
			} else {
				var leaf = $elm$core$Array$Leaf(
					A3($elm$core$Elm$JsArray$initialize, $elm$core$Array$branchFactor, fromIndex, fn));
				var $temp$fn = fn,
					$temp$fromIndex = fromIndex - $elm$core$Array$branchFactor,
					$temp$len = len,
					$temp$nodeList = A2($elm$core$List$cons, leaf, nodeList),
					$temp$tail = tail;
				fn = $temp$fn;
				fromIndex = $temp$fromIndex;
				len = $temp$len;
				nodeList = $temp$nodeList;
				tail = $temp$tail;
				continue initializeHelp;
			}
		}
	});
var $elm$core$Basics$remainderBy = _Basics_remainderBy;
var $elm$core$Array$initialize = F2(
	function (len, fn) {
		if (len <= 0) {
			return $elm$core$Array$empty;
		} else {
			var tailLen = len % $elm$core$Array$branchFactor;
			var tail = A3($elm$core$Elm$JsArray$initialize, tailLen, len - tailLen, fn);
			var initialFromIndex = (len - tailLen) - $elm$core$Array$branchFactor;
			return A5($elm$core$Array$initializeHelp, fn, initialFromIndex, len, _List_Nil, tail);
		}
	});
var $elm$core$Basics$True = 0;
var $elm$core$Result$isOk = function (result) {
	if (!result.$) {
		return true;
	} else {
		return false;
	}
};
var $elm$json$Json$Decode$map = _Json_map1;
var $elm$json$Json$Decode$map2 = _Json_map2;
var $elm$json$Json$Decode$succeed = _Json_succeed;
var $elm$virtual_dom$VirtualDom$toHandlerInt = function (handler) {
	switch (handler.$) {
		case 0:
			return 0;
		case 1:
			return 1;
		case 2:
			return 2;
		default:
			return 3;
	}
};
var $elm$browser$Browser$External = function (a) {
	return {$: 1, a: a};
};
var $elm$browser$Browser$Internal = function (a) {
	return {$: 0, a: a};
};
var $elm$core$Basics$identity = function (x) {
	return x;
};
var $elm$browser$Browser$Dom$NotFound = $elm$core$Basics$identity;
var $elm$url$Url$Http = 0;
var $elm$url$Url$Https = 1;
var $elm$url$Url$Url = F6(
	function (protocol, host, port_, path, query, fragment) {
		return {aQ: fragment, aT: host, a4: path, a6: port_, ba: protocol, au: query};
	});
var $elm$core$String$contains = _String_contains;
var $elm$core$String$length = _String_length;
var $elm$core$String$slice = _String_slice;
var $elm$core$String$dropLeft = F2(
	function (n, string) {
		return (n < 1) ? string : A3(
			$elm$core$String$slice,
			n,
			$elm$core$String$length(string),
			string);
	});
var $elm$core$String$indexes = _String_indexes;
var $elm$core$String$isEmpty = function (string) {
	return string === '';
};
var $elm$core$String$left = F2(
	function (n, string) {
		return (n < 1) ? '' : A3($elm$core$String$slice, 0, n, string);
	});
var $elm$core$String$toInt = _String_toInt;
var $elm$url$Url$chompBeforePath = F5(
	function (protocol, path, params, frag, str) {
		if ($elm$core$String$isEmpty(str) || A2($elm$core$String$contains, '@', str)) {
			return $elm$core$Maybe$Nothing;
		} else {
			var _v0 = A2($elm$core$String$indexes, ':', str);
			if (!_v0.b) {
				return $elm$core$Maybe$Just(
					A6($elm$url$Url$Url, protocol, str, $elm$core$Maybe$Nothing, path, params, frag));
			} else {
				if (!_v0.b.b) {
					var i = _v0.a;
					var _v1 = $elm$core$String$toInt(
						A2($elm$core$String$dropLeft, i + 1, str));
					if (_v1.$ === 1) {
						return $elm$core$Maybe$Nothing;
					} else {
						var port_ = _v1;
						return $elm$core$Maybe$Just(
							A6(
								$elm$url$Url$Url,
								protocol,
								A2($elm$core$String$left, i, str),
								port_,
								path,
								params,
								frag));
					}
				} else {
					return $elm$core$Maybe$Nothing;
				}
			}
		}
	});
var $elm$url$Url$chompBeforeQuery = F4(
	function (protocol, params, frag, str) {
		if ($elm$core$String$isEmpty(str)) {
			return $elm$core$Maybe$Nothing;
		} else {
			var _v0 = A2($elm$core$String$indexes, '/', str);
			if (!_v0.b) {
				return A5($elm$url$Url$chompBeforePath, protocol, '/', params, frag, str);
			} else {
				var i = _v0.a;
				return A5(
					$elm$url$Url$chompBeforePath,
					protocol,
					A2($elm$core$String$dropLeft, i, str),
					params,
					frag,
					A2($elm$core$String$left, i, str));
			}
		}
	});
var $elm$url$Url$chompBeforeFragment = F3(
	function (protocol, frag, str) {
		if ($elm$core$String$isEmpty(str)) {
			return $elm$core$Maybe$Nothing;
		} else {
			var _v0 = A2($elm$core$String$indexes, '?', str);
			if (!_v0.b) {
				return A4($elm$url$Url$chompBeforeQuery, protocol, $elm$core$Maybe$Nothing, frag, str);
			} else {
				var i = _v0.a;
				return A4(
					$elm$url$Url$chompBeforeQuery,
					protocol,
					$elm$core$Maybe$Just(
						A2($elm$core$String$dropLeft, i + 1, str)),
					frag,
					A2($elm$core$String$left, i, str));
			}
		}
	});
var $elm$url$Url$chompAfterProtocol = F2(
	function (protocol, str) {
		if ($elm$core$String$isEmpty(str)) {
			return $elm$core$Maybe$Nothing;
		} else {
			var _v0 = A2($elm$core$String$indexes, '#', str);
			if (!_v0.b) {
				return A3($elm$url$Url$chompBeforeFragment, protocol, $elm$core$Maybe$Nothing, str);
			} else {
				var i = _v0.a;
				return A3(
					$elm$url$Url$chompBeforeFragment,
					protocol,
					$elm$core$Maybe$Just(
						A2($elm$core$String$dropLeft, i + 1, str)),
					A2($elm$core$String$left, i, str));
			}
		}
	});
var $elm$core$String$startsWith = _String_startsWith;
var $elm$url$Url$fromString = function (str) {
	return A2($elm$core$String$startsWith, 'http://', str) ? A2(
		$elm$url$Url$chompAfterProtocol,
		0,
		A2($elm$core$String$dropLeft, 7, str)) : (A2($elm$core$String$startsWith, 'https://', str) ? A2(
		$elm$url$Url$chompAfterProtocol,
		1,
		A2($elm$core$String$dropLeft, 8, str)) : $elm$core$Maybe$Nothing);
};
var $elm$core$Basics$never = function (_v0) {
	never:
	while (true) {
		var nvr = _v0;
		var $temp$_v0 = nvr;
		_v0 = $temp$_v0;
		continue never;
	}
};
var $elm$core$Task$Perform = $elm$core$Basics$identity;
var $elm$core$Task$succeed = _Scheduler_succeed;
var $elm$core$Task$init = $elm$core$Task$succeed(0);
var $elm$core$List$foldrHelper = F4(
	function (fn, acc, ctr, ls) {
		if (!ls.b) {
			return acc;
		} else {
			var a = ls.a;
			var r1 = ls.b;
			if (!r1.b) {
				return A2(fn, a, acc);
			} else {
				var b = r1.a;
				var r2 = r1.b;
				if (!r2.b) {
					return A2(
						fn,
						a,
						A2(fn, b, acc));
				} else {
					var c = r2.a;
					var r3 = r2.b;
					if (!r3.b) {
						return A2(
							fn,
							a,
							A2(
								fn,
								b,
								A2(fn, c, acc)));
					} else {
						var d = r3.a;
						var r4 = r3.b;
						var res = (ctr > 500) ? A3(
							$elm$core$List$foldl,
							fn,
							acc,
							$elm$core$List$reverse(r4)) : A4($elm$core$List$foldrHelper, fn, acc, ctr + 1, r4);
						return A2(
							fn,
							a,
							A2(
								fn,
								b,
								A2(
									fn,
									c,
									A2(fn, d, res))));
					}
				}
			}
		}
	});
var $elm$core$List$foldr = F3(
	function (fn, acc, ls) {
		return A4($elm$core$List$foldrHelper, fn, acc, 0, ls);
	});
var $elm$core$List$map = F2(
	function (f, xs) {
		return A3(
			$elm$core$List$foldr,
			F2(
				function (x, acc) {
					return A2(
						$elm$core$List$cons,
						f(x),
						acc);
				}),
			_List_Nil,
			xs);
	});
var $elm$core$Task$andThen = _Scheduler_andThen;
var $elm$core$Task$map = F2(
	function (func, taskA) {
		return A2(
			$elm$core$Task$andThen,
			function (a) {
				return $elm$core$Task$succeed(
					func(a));
			},
			taskA);
	});
var $elm$core$Task$map2 = F3(
	function (func, taskA, taskB) {
		return A2(
			$elm$core$Task$andThen,
			function (a) {
				return A2(
					$elm$core$Task$andThen,
					function (b) {
						return $elm$core$Task$succeed(
							A2(func, a, b));
					},
					taskB);
			},
			taskA);
	});
var $elm$core$Task$sequence = function (tasks) {
	return A3(
		$elm$core$List$foldr,
		$elm$core$Task$map2($elm$core$List$cons),
		$elm$core$Task$succeed(_List_Nil),
		tasks);
};
var $elm$core$Platform$sendToApp = _Platform_sendToApp;
var $elm$core$Task$spawnCmd = F2(
	function (router, _v0) {
		var task = _v0;
		return _Scheduler_spawn(
			A2(
				$elm$core$Task$andThen,
				$elm$core$Platform$sendToApp(router),
				task));
	});
var $elm$core$Task$onEffects = F3(
	function (router, commands, state) {
		return A2(
			$elm$core$Task$map,
			function (_v0) {
				return 0;
			},
			$elm$core$Task$sequence(
				A2(
					$elm$core$List$map,
					$elm$core$Task$spawnCmd(router),
					commands)));
	});
var $elm$core$Task$onSelfMsg = F3(
	function (_v0, _v1, _v2) {
		return $elm$core$Task$succeed(0);
	});
var $elm$core$Task$cmdMap = F2(
	function (tagger, _v0) {
		var task = _v0;
		return A2($elm$core$Task$map, tagger, task);
	});
_Platform_effectManagers['Task'] = _Platform_createManager($elm$core$Task$init, $elm$core$Task$onEffects, $elm$core$Task$onSelfMsg, $elm$core$Task$cmdMap);
var $elm$core$Task$command = _Platform_leaf('Task');
var $elm$core$Task$perform = F2(
	function (toMessage, task) {
		return $elm$core$Task$command(
			A2($elm$core$Task$map, toMessage, task));
	});
var $elm$browser$Browser$element = _Browser_element;
var $author$project$Dashboard$Loading = function (a) {
	return {$: 0, a: a};
};
var $author$project$Dashboard$GotModel = function (a) {
	return {$: 0, a: a};
};
var $elm$json$Json$Decode$decodeString = _Json_runOnString;
var $elm$http$Http$BadStatus_ = F2(
	function (a, b) {
		return {$: 3, a: a, b: b};
	});
var $elm$http$Http$BadUrl_ = function (a) {
	return {$: 0, a: a};
};
var $elm$http$Http$GoodStatus_ = F2(
	function (a, b) {
		return {$: 4, a: a, b: b};
	});
var $elm$http$Http$NetworkError_ = {$: 2};
var $elm$http$Http$Receiving = function (a) {
	return {$: 1, a: a};
};
var $elm$http$Http$Sending = function (a) {
	return {$: 0, a: a};
};
var $elm$http$Http$Timeout_ = {$: 1};
var $elm$core$Dict$RBEmpty_elm_builtin = {$: -2};
var $elm$core$Dict$empty = $elm$core$Dict$RBEmpty_elm_builtin;
var $elm$core$Maybe$isJust = function (maybe) {
	if (!maybe.$) {
		return true;
	} else {
		return false;
	}
};
var $elm$core$Platform$sendToSelf = _Platform_sendToSelf;
var $elm$core$Basics$compare = _Utils_compare;
var $elm$core$Dict$get = F2(
	function (targetKey, dict) {
		get:
		while (true) {
			if (dict.$ === -2) {
				return $elm$core$Maybe$Nothing;
			} else {
				var key = dict.b;
				var value = dict.c;
				var left = dict.d;
				var right = dict.e;
				var _v1 = A2($elm$core$Basics$compare, targetKey, key);
				switch (_v1) {
					case 0:
						var $temp$targetKey = targetKey,
							$temp$dict = left;
						targetKey = $temp$targetKey;
						dict = $temp$dict;
						continue get;
					case 1:
						return $elm$core$Maybe$Just(value);
					default:
						var $temp$targetKey = targetKey,
							$temp$dict = right;
						targetKey = $temp$targetKey;
						dict = $temp$dict;
						continue get;
				}
			}
		}
	});
var $elm$core$Dict$Black = 1;
var $elm$core$Dict$RBNode_elm_builtin = F5(
	function (a, b, c, d, e) {
		return {$: -1, a: a, b: b, c: c, d: d, e: e};
	});
var $elm$core$Dict$Red = 0;
var $elm$core$Dict$balance = F5(
	function (color, key, value, left, right) {
		if ((right.$ === -1) && (!right.a)) {
			var _v1 = right.a;
			var rK = right.b;
			var rV = right.c;
			var rLeft = right.d;
			var rRight = right.e;
			if ((left.$ === -1) && (!left.a)) {
				var _v3 = left.a;
				var lK = left.b;
				var lV = left.c;
				var lLeft = left.d;
				var lRight = left.e;
				return A5(
					$elm$core$Dict$RBNode_elm_builtin,
					0,
					key,
					value,
					A5($elm$core$Dict$RBNode_elm_builtin, 1, lK, lV, lLeft, lRight),
					A5($elm$core$Dict$RBNode_elm_builtin, 1, rK, rV, rLeft, rRight));
			} else {
				return A5(
					$elm$core$Dict$RBNode_elm_builtin,
					color,
					rK,
					rV,
					A5($elm$core$Dict$RBNode_elm_builtin, 0, key, value, left, rLeft),
					rRight);
			}
		} else {
			if ((((left.$ === -1) && (!left.a)) && (left.d.$ === -1)) && (!left.d.a)) {
				var _v5 = left.a;
				var lK = left.b;
				var lV = left.c;
				var _v6 = left.d;
				var _v7 = _v6.a;
				var llK = _v6.b;
				var llV = _v6.c;
				var llLeft = _v6.d;
				var llRight = _v6.e;
				var lRight = left.e;
				return A5(
					$elm$core$Dict$RBNode_elm_builtin,
					0,
					lK,
					lV,
					A5($elm$core$Dict$RBNode_elm_builtin, 1, llK, llV, llLeft, llRight),
					A5($elm$core$Dict$RBNode_elm_builtin, 1, key, value, lRight, right));
			} else {
				return A5($elm$core$Dict$RBNode_elm_builtin, color, key, value, left, right);
			}
		}
	});
var $elm$core$Dict$insertHelp = F3(
	function (key, value, dict) {
		if (dict.$ === -2) {
			return A5($elm$core$Dict$RBNode_elm_builtin, 0, key, value, $elm$core$Dict$RBEmpty_elm_builtin, $elm$core$Dict$RBEmpty_elm_builtin);
		} else {
			var nColor = dict.a;
			var nKey = dict.b;
			var nValue = dict.c;
			var nLeft = dict.d;
			var nRight = dict.e;
			var _v1 = A2($elm$core$Basics$compare, key, nKey);
			switch (_v1) {
				case 0:
					return A5(
						$elm$core$Dict$balance,
						nColor,
						nKey,
						nValue,
						A3($elm$core$Dict$insertHelp, key, value, nLeft),
						nRight);
				case 1:
					return A5($elm$core$Dict$RBNode_elm_builtin, nColor, nKey, value, nLeft, nRight);
				default:
					return A5(
						$elm$core$Dict$balance,
						nColor,
						nKey,
						nValue,
						nLeft,
						A3($elm$core$Dict$insertHelp, key, value, nRight));
			}
		}
	});
var $elm$core$Dict$insert = F3(
	function (key, value, dict) {
		var _v0 = A3($elm$core$Dict$insertHelp, key, value, dict);
		if ((_v0.$ === -1) && (!_v0.a)) {
			var _v1 = _v0.a;
			var k = _v0.b;
			var v = _v0.c;
			var l = _v0.d;
			var r = _v0.e;
			return A5($elm$core$Dict$RBNode_elm_builtin, 1, k, v, l, r);
		} else {
			var x = _v0;
			return x;
		}
	});
var $elm$core$Dict$getMin = function (dict) {
	getMin:
	while (true) {
		if ((dict.$ === -1) && (dict.d.$ === -1)) {
			var left = dict.d;
			var $temp$dict = left;
			dict = $temp$dict;
			continue getMin;
		} else {
			return dict;
		}
	}
};
var $elm$core$Dict$moveRedLeft = function (dict) {
	if (((dict.$ === -1) && (dict.d.$ === -1)) && (dict.e.$ === -1)) {
		if ((dict.e.d.$ === -1) && (!dict.e.d.a)) {
			var clr = dict.a;
			var k = dict.b;
			var v = dict.c;
			var _v1 = dict.d;
			var lClr = _v1.a;
			var lK = _v1.b;
			var lV = _v1.c;
			var lLeft = _v1.d;
			var lRight = _v1.e;
			var _v2 = dict.e;
			var rClr = _v2.a;
			var rK = _v2.b;
			var rV = _v2.c;
			var rLeft = _v2.d;
			var _v3 = rLeft.a;
			var rlK = rLeft.b;
			var rlV = rLeft.c;
			var rlL = rLeft.d;
			var rlR = rLeft.e;
			var rRight = _v2.e;
			return A5(
				$elm$core$Dict$RBNode_elm_builtin,
				0,
				rlK,
				rlV,
				A5(
					$elm$core$Dict$RBNode_elm_builtin,
					1,
					k,
					v,
					A5($elm$core$Dict$RBNode_elm_builtin, 0, lK, lV, lLeft, lRight),
					rlL),
				A5($elm$core$Dict$RBNode_elm_builtin, 1, rK, rV, rlR, rRight));
		} else {
			var clr = dict.a;
			var k = dict.b;
			var v = dict.c;
			var _v4 = dict.d;
			var lClr = _v4.a;
			var lK = _v4.b;
			var lV = _v4.c;
			var lLeft = _v4.d;
			var lRight = _v4.e;
			var _v5 = dict.e;
			var rClr = _v5.a;
			var rK = _v5.b;
			var rV = _v5.c;
			var rLeft = _v5.d;
			var rRight = _v5.e;
			if (clr === 1) {
				return A5(
					$elm$core$Dict$RBNode_elm_builtin,
					1,
					k,
					v,
					A5($elm$core$Dict$RBNode_elm_builtin, 0, lK, lV, lLeft, lRight),
					A5($elm$core$Dict$RBNode_elm_builtin, 0, rK, rV, rLeft, rRight));
			} else {
				return A5(
					$elm$core$Dict$RBNode_elm_builtin,
					1,
					k,
					v,
					A5($elm$core$Dict$RBNode_elm_builtin, 0, lK, lV, lLeft, lRight),
					A5($elm$core$Dict$RBNode_elm_builtin, 0, rK, rV, rLeft, rRight));
			}
		}
	} else {
		return dict;
	}
};
var $elm$core$Dict$moveRedRight = function (dict) {
	if (((dict.$ === -1) && (dict.d.$ === -1)) && (dict.e.$ === -1)) {
		if ((dict.d.d.$ === -1) && (!dict.d.d.a)) {
			var clr = dict.a;
			var k = dict.b;
			var v = dict.c;
			var _v1 = dict.d;
			var lClr = _v1.a;
			var lK = _v1.b;
			var lV = _v1.c;
			var _v2 = _v1.d;
			var _v3 = _v2.a;
			var llK = _v2.b;
			var llV = _v2.c;
			var llLeft = _v2.d;
			var llRight = _v2.e;
			var lRight = _v1.e;
			var _v4 = dict.e;
			var rClr = _v4.a;
			var rK = _v4.b;
			var rV = _v4.c;
			var rLeft = _v4.d;
			var rRight = _v4.e;
			return A5(
				$elm$core$Dict$RBNode_elm_builtin,
				0,
				lK,
				lV,
				A5($elm$core$Dict$RBNode_elm_builtin, 1, llK, llV, llLeft, llRight),
				A5(
					$elm$core$Dict$RBNode_elm_builtin,
					1,
					k,
					v,
					lRight,
					A5($elm$core$Dict$RBNode_elm_builtin, 0, rK, rV, rLeft, rRight)));
		} else {
			var clr = dict.a;
			var k = dict.b;
			var v = dict.c;
			var _v5 = dict.d;
			var lClr = _v5.a;
			var lK = _v5.b;
			var lV = _v5.c;
			var lLeft = _v5.d;
			var lRight = _v5.e;
			var _v6 = dict.e;
			var rClr = _v6.a;
			var rK = _v6.b;
			var rV = _v6.c;
			var rLeft = _v6.d;
			var rRight = _v6.e;
			if (clr === 1) {
				return A5(
					$elm$core$Dict$RBNode_elm_builtin,
					1,
					k,
					v,
					A5($elm$core$Dict$RBNode_elm_builtin, 0, lK, lV, lLeft, lRight),
					A5($elm$core$Dict$RBNode_elm_builtin, 0, rK, rV, rLeft, rRight));
			} else {
				return A5(
					$elm$core$Dict$RBNode_elm_builtin,
					1,
					k,
					v,
					A5($elm$core$Dict$RBNode_elm_builtin, 0, lK, lV, lLeft, lRight),
					A5($elm$core$Dict$RBNode_elm_builtin, 0, rK, rV, rLeft, rRight));
			}
		}
	} else {
		return dict;
	}
};
var $elm$core$Dict$removeHelpPrepEQGT = F7(
	function (targetKey, dict, color, key, value, left, right) {
		if ((left.$ === -1) && (!left.a)) {
			var _v1 = left.a;
			var lK = left.b;
			var lV = left.c;
			var lLeft = left.d;
			var lRight = left.e;
			return A5(
				$elm$core$Dict$RBNode_elm_builtin,
				color,
				lK,
				lV,
				lLeft,
				A5($elm$core$Dict$RBNode_elm_builtin, 0, key, value, lRight, right));
		} else {
			_v2$2:
			while (true) {
				if ((right.$ === -1) && (right.a === 1)) {
					if (right.d.$ === -1) {
						if (right.d.a === 1) {
							var _v3 = right.a;
							var _v4 = right.d;
							var _v5 = _v4.a;
							return $elm$core$Dict$moveRedRight(dict);
						} else {
							break _v2$2;
						}
					} else {
						var _v6 = right.a;
						var _v7 = right.d;
						return $elm$core$Dict$moveRedRight(dict);
					}
				} else {
					break _v2$2;
				}
			}
			return dict;
		}
	});
var $elm$core$Dict$removeMin = function (dict) {
	if ((dict.$ === -1) && (dict.d.$ === -1)) {
		var color = dict.a;
		var key = dict.b;
		var value = dict.c;
		var left = dict.d;
		var lColor = left.a;
		var lLeft = left.d;
		var right = dict.e;
		if (lColor === 1) {
			if ((lLeft.$ === -1) && (!lLeft.a)) {
				var _v3 = lLeft.a;
				return A5(
					$elm$core$Dict$RBNode_elm_builtin,
					color,
					key,
					value,
					$elm$core$Dict$removeMin(left),
					right);
			} else {
				var _v4 = $elm$core$Dict$moveRedLeft(dict);
				if (_v4.$ === -1) {
					var nColor = _v4.a;
					var nKey = _v4.b;
					var nValue = _v4.c;
					var nLeft = _v4.d;
					var nRight = _v4.e;
					return A5(
						$elm$core$Dict$balance,
						nColor,
						nKey,
						nValue,
						$elm$core$Dict$removeMin(nLeft),
						nRight);
				} else {
					return $elm$core$Dict$RBEmpty_elm_builtin;
				}
			}
		} else {
			return A5(
				$elm$core$Dict$RBNode_elm_builtin,
				color,
				key,
				value,
				$elm$core$Dict$removeMin(left),
				right);
		}
	} else {
		return $elm$core$Dict$RBEmpty_elm_builtin;
	}
};
var $elm$core$Dict$removeHelp = F2(
	function (targetKey, dict) {
		if (dict.$ === -2) {
			return $elm$core$Dict$RBEmpty_elm_builtin;
		} else {
			var color = dict.a;
			var key = dict.b;
			var value = dict.c;
			var left = dict.d;
			var right = dict.e;
			if (_Utils_cmp(targetKey, key) < 0) {
				if ((left.$ === -1) && (left.a === 1)) {
					var _v4 = left.a;
					var lLeft = left.d;
					if ((lLeft.$ === -1) && (!lLeft.a)) {
						var _v6 = lLeft.a;
						return A5(
							$elm$core$Dict$RBNode_elm_builtin,
							color,
							key,
							value,
							A2($elm$core$Dict$removeHelp, targetKey, left),
							right);
					} else {
						var _v7 = $elm$core$Dict$moveRedLeft(dict);
						if (_v7.$ === -1) {
							var nColor = _v7.a;
							var nKey = _v7.b;
							var nValue = _v7.c;
							var nLeft = _v7.d;
							var nRight = _v7.e;
							return A5(
								$elm$core$Dict$balance,
								nColor,
								nKey,
								nValue,
								A2($elm$core$Dict$removeHelp, targetKey, nLeft),
								nRight);
						} else {
							return $elm$core$Dict$RBEmpty_elm_builtin;
						}
					}
				} else {
					return A5(
						$elm$core$Dict$RBNode_elm_builtin,
						color,
						key,
						value,
						A2($elm$core$Dict$removeHelp, targetKey, left),
						right);
				}
			} else {
				return A2(
					$elm$core$Dict$removeHelpEQGT,
					targetKey,
					A7($elm$core$Dict$removeHelpPrepEQGT, targetKey, dict, color, key, value, left, right));
			}
		}
	});
var $elm$core$Dict$removeHelpEQGT = F2(
	function (targetKey, dict) {
		if (dict.$ === -1) {
			var color = dict.a;
			var key = dict.b;
			var value = dict.c;
			var left = dict.d;
			var right = dict.e;
			if (_Utils_eq(targetKey, key)) {
				var _v1 = $elm$core$Dict$getMin(right);
				if (_v1.$ === -1) {
					var minKey = _v1.b;
					var minValue = _v1.c;
					return A5(
						$elm$core$Dict$balance,
						color,
						minKey,
						minValue,
						left,
						$elm$core$Dict$removeMin(right));
				} else {
					return $elm$core$Dict$RBEmpty_elm_builtin;
				}
			} else {
				return A5(
					$elm$core$Dict$balance,
					color,
					key,
					value,
					left,
					A2($elm$core$Dict$removeHelp, targetKey, right));
			}
		} else {
			return $elm$core$Dict$RBEmpty_elm_builtin;
		}
	});
var $elm$core$Dict$remove = F2(
	function (key, dict) {
		var _v0 = A2($elm$core$Dict$removeHelp, key, dict);
		if ((_v0.$ === -1) && (!_v0.a)) {
			var _v1 = _v0.a;
			var k = _v0.b;
			var v = _v0.c;
			var l = _v0.d;
			var r = _v0.e;
			return A5($elm$core$Dict$RBNode_elm_builtin, 1, k, v, l, r);
		} else {
			var x = _v0;
			return x;
		}
	});
var $elm$core$Dict$update = F3(
	function (targetKey, alter, dictionary) {
		var _v0 = alter(
			A2($elm$core$Dict$get, targetKey, dictionary));
		if (!_v0.$) {
			var value = _v0.a;
			return A3($elm$core$Dict$insert, targetKey, value, dictionary);
		} else {
			return A2($elm$core$Dict$remove, targetKey, dictionary);
		}
	});
var $elm$core$Basics$composeR = F3(
	function (f, g, x) {
		return g(
			f(x));
	});
var $elm$http$Http$expectStringResponse = F2(
	function (toMsg, toResult) {
		return A3(
			_Http_expect,
			'',
			$elm$core$Basics$identity,
			A2($elm$core$Basics$composeR, toResult, toMsg));
	});
var $elm$core$Result$mapError = F2(
	function (f, result) {
		if (!result.$) {
			var v = result.a;
			return $elm$core$Result$Ok(v);
		} else {
			var e = result.a;
			return $elm$core$Result$Err(
				f(e));
		}
	});
var $elm$http$Http$BadBody = function (a) {
	return {$: 4, a: a};
};
var $elm$http$Http$BadStatus = function (a) {
	return {$: 3, a: a};
};
var $elm$http$Http$BadUrl = function (a) {
	return {$: 0, a: a};
};
var $elm$http$Http$NetworkError = {$: 2};
var $elm$http$Http$Timeout = {$: 1};
var $elm$http$Http$resolve = F2(
	function (toResult, response) {
		switch (response.$) {
			case 0:
				var url = response.a;
				return $elm$core$Result$Err(
					$elm$http$Http$BadUrl(url));
			case 1:
				return $elm$core$Result$Err($elm$http$Http$Timeout);
			case 2:
				return $elm$core$Result$Err($elm$http$Http$NetworkError);
			case 3:
				var metadata = response.a;
				return $elm$core$Result$Err(
					$elm$http$Http$BadStatus(metadata.cg));
			default:
				var body = response.b;
				return A2(
					$elm$core$Result$mapError,
					$elm$http$Http$BadBody,
					toResult(body));
		}
	});
var $elm$http$Http$expectJson = F2(
	function (toMsg, decoder) {
		return A2(
			$elm$http$Http$expectStringResponse,
			toMsg,
			$elm$http$Http$resolve(
				function (string) {
					return A2(
						$elm$core$Result$mapError,
						$elm$json$Json$Decode$errorToString,
						A2($elm$json$Json$Decode$decodeString, decoder, string));
				}));
	});
var $elm$http$Http$emptyBody = _Http_emptyBody;
var $elm$http$Http$Request = function (a) {
	return {$: 1, a: a};
};
var $elm$http$Http$State = F2(
	function (reqs, subs) {
		return {bc: reqs, bt: subs};
	});
var $elm$http$Http$init = $elm$core$Task$succeed(
	A2($elm$http$Http$State, $elm$core$Dict$empty, _List_Nil));
var $elm$core$Process$kill = _Scheduler_kill;
var $elm$core$Process$spawn = _Scheduler_spawn;
var $elm$http$Http$updateReqs = F3(
	function (router, cmds, reqs) {
		updateReqs:
		while (true) {
			if (!cmds.b) {
				return $elm$core$Task$succeed(reqs);
			} else {
				var cmd = cmds.a;
				var otherCmds = cmds.b;
				if (!cmd.$) {
					var tracker = cmd.a;
					var _v2 = A2($elm$core$Dict$get, tracker, reqs);
					if (_v2.$ === 1) {
						var $temp$router = router,
							$temp$cmds = otherCmds,
							$temp$reqs = reqs;
						router = $temp$router;
						cmds = $temp$cmds;
						reqs = $temp$reqs;
						continue updateReqs;
					} else {
						var pid = _v2.a;
						return A2(
							$elm$core$Task$andThen,
							function (_v3) {
								return A3(
									$elm$http$Http$updateReqs,
									router,
									otherCmds,
									A2($elm$core$Dict$remove, tracker, reqs));
							},
							$elm$core$Process$kill(pid));
					}
				} else {
					var req = cmd.a;
					return A2(
						$elm$core$Task$andThen,
						function (pid) {
							var _v4 = req.cp;
							if (_v4.$ === 1) {
								return A3($elm$http$Http$updateReqs, router, otherCmds, reqs);
							} else {
								var tracker = _v4.a;
								return A3(
									$elm$http$Http$updateReqs,
									router,
									otherCmds,
									A3($elm$core$Dict$insert, tracker, pid, reqs));
							}
						},
						$elm$core$Process$spawn(
							A3(
								_Http_toTask,
								router,
								$elm$core$Platform$sendToApp(router),
								req)));
				}
			}
		}
	});
var $elm$http$Http$onEffects = F4(
	function (router, cmds, subs, state) {
		return A2(
			$elm$core$Task$andThen,
			function (reqs) {
				return $elm$core$Task$succeed(
					A2($elm$http$Http$State, reqs, subs));
			},
			A3($elm$http$Http$updateReqs, router, cmds, state.bc));
	});
var $elm$core$List$maybeCons = F3(
	function (f, mx, xs) {
		var _v0 = f(mx);
		if (!_v0.$) {
			var x = _v0.a;
			return A2($elm$core$List$cons, x, xs);
		} else {
			return xs;
		}
	});
var $elm$core$List$filterMap = F2(
	function (f, xs) {
		return A3(
			$elm$core$List$foldr,
			$elm$core$List$maybeCons(f),
			_List_Nil,
			xs);
	});
var $elm$http$Http$maybeSend = F4(
	function (router, desiredTracker, progress, _v0) {
		var actualTracker = _v0.a;
		var toMsg = _v0.b;
		return _Utils_eq(desiredTracker, actualTracker) ? $elm$core$Maybe$Just(
			A2(
				$elm$core$Platform$sendToApp,
				router,
				toMsg(progress))) : $elm$core$Maybe$Nothing;
	});
var $elm$http$Http$onSelfMsg = F3(
	function (router, _v0, state) {
		var tracker = _v0.a;
		var progress = _v0.b;
		return A2(
			$elm$core$Task$andThen,
			function (_v1) {
				return $elm$core$Task$succeed(state);
			},
			$elm$core$Task$sequence(
				A2(
					$elm$core$List$filterMap,
					A3($elm$http$Http$maybeSend, router, tracker, progress),
					state.bt)));
	});
var $elm$http$Http$Cancel = function (a) {
	return {$: 0, a: a};
};
var $elm$http$Http$cmdMap = F2(
	function (func, cmd) {
		if (!cmd.$) {
			var tracker = cmd.a;
			return $elm$http$Http$Cancel(tracker);
		} else {
			var r = cmd.a;
			return $elm$http$Http$Request(
				{
					bF: r.bF,
					aG: r.aG,
					ao: A2(_Http_mapExpect, func, r.ao),
					bW: r.bW,
					b1: r.b1,
					cl: r.cl,
					cp: r.cp,
					aC: r.aC
				});
		}
	});
var $elm$http$Http$MySub = F2(
	function (a, b) {
		return {$: 0, a: a, b: b};
	});
var $elm$http$Http$subMap = F2(
	function (func, _v0) {
		var tracker = _v0.a;
		var toMsg = _v0.b;
		return A2(
			$elm$http$Http$MySub,
			tracker,
			A2($elm$core$Basics$composeR, toMsg, func));
	});
_Platform_effectManagers['Http'] = _Platform_createManager($elm$http$Http$init, $elm$http$Http$onEffects, $elm$http$Http$onSelfMsg, $elm$http$Http$cmdMap, $elm$http$Http$subMap);
var $elm$http$Http$command = _Platform_leaf('Http');
var $elm$http$Http$subscription = _Platform_leaf('Http');
var $elm$http$Http$request = function (r) {
	return $elm$http$Http$command(
		$elm$http$Http$Request(
			{bF: false, aG: r.aG, ao: r.ao, bW: r.bW, b1: r.b1, cl: r.cl, cp: r.cp, aC: r.aC}));
};
var $elm$http$Http$get = function (r) {
	return $elm$http$Http$request(
		{aG: $elm$http$Http$emptyBody, ao: r.ao, bW: _List_Nil, b1: 'GET', cl: $elm$core$Maybe$Nothing, cp: $elm$core$Maybe$Nothing, aC: r.aC});
};
var $author$project$Dashboard$Payload = F4(
	function (dateStr, inProgress, states, counts) {
		return {N: counts, G: dateStr, J: inProgress, k: states};
	});
var $elm$core$Dict$fromList = function (assocs) {
	return A3(
		$elm$core$List$foldl,
		F2(
			function (_v0, dict) {
				var key = _v0.a;
				var value = _v0.b;
				return A3($elm$core$Dict$insert, key, value, dict);
			}),
		$elm$core$Dict$empty,
		assocs);
};
var $elm$json$Json$Decode$keyValuePairs = _Json_decodeKeyValuePairs;
var $elm$json$Json$Decode$dict = function (decoder) {
	return A2(
		$elm$json$Json$Decode$map,
		$elm$core$Dict$fromList,
		$elm$json$Json$Decode$keyValuePairs(decoder));
};
var $author$project$Dashboard$InProgress = F2(
	function (count, tasks) {
		return {bN: count, bw: tasks};
	});
var $elm$json$Json$Decode$field = _Json_decodeField;
var $elm$json$Json$Decode$int = _Json_decodeInt;
var $elm$json$Json$Decode$list = _Json_decodeList;
var $author$project$Catalog$Task = function (cardClass) {
	return function (desc) {
		return function (metaBits) {
			return function (uuid) {
				return function (shortUuid) {
					return function (isActive) {
						return function (pills) {
							return function (notes) {
								return function (annotations) {
									return function (project) {
										return function (tags) {
											return function (waitingOn) {
												return function (urgency) {
													return function (dueISO) {
														return function (doneISO) {
															return function (searchText) {
																return function (flowStage) {
																	return function (flowStages) {
																		return function (rank) {
																			return {bG: annotations, bI: cardClass, bQ: desc, V: doneISO, W: dueISO, aP: flowStage, ah: flowStages, b$: isActive, b0: metaBits, b3: notes, b8: pills, v: project, av: rank, bk: searchText, br: shortUuid, cj: tags, aB: urgency, ac: uuid, cr: waitingOn};
																		};
																	};
																};
															};
														};
													};
												};
											};
										};
									};
								};
							};
						};
					};
				};
			};
		};
	};
};
var $elm$json$Json$Decode$bool = _Json_decodeBool;
var $elm$json$Json$Decode$float = _Json_decodeFloat;
var $elm$json$Json$Decode$null = _Json_decodeNull;
var $elm$json$Json$Decode$oneOf = _Json_oneOf;
var $elm$json$Json$Decode$nullable = function (decoder) {
	return $elm$json$Json$Decode$oneOf(
		_List_fromArray(
			[
				$elm$json$Json$Decode$null($elm$core$Maybe$Nothing),
				A2($elm$json$Json$Decode$map, $elm$core$Maybe$Just, decoder)
			]));
};
var $author$project$Catalog$Pill = F2(
	function (cls, text) {
		return {an: cls, bx: text};
	});
var $elm$json$Json$Decode$string = _Json_decodeString;
var $author$project$Catalog$pillDecoder = A3(
	$elm$json$Json$Decode$map2,
	$author$project$Catalog$Pill,
	A2($elm$json$Json$Decode$field, 'cls', $elm$json$Json$Decode$string),
	A2($elm$json$Json$Decode$field, 'text', $elm$json$Json$Decode$string));
var $NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$custom = $elm$json$Json$Decode$map2($elm$core$Basics$apR);
var $NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required = F3(
	function (key, valDecoder, decoder) {
		return A2(
			$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$custom,
			A2($elm$json$Json$Decode$field, key, valDecoder),
			decoder);
	});
var $author$project$Catalog$taskDecoder = A3(
	$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
	'rank',
	$elm$json$Json$Decode$nullable($elm$json$Json$Decode$float),
	A3(
		$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
		'flowStages',
		$elm$json$Json$Decode$list($elm$json$Json$Decode$string),
		A3(
			$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
			'flowStage',
			$elm$json$Json$Decode$nullable($elm$json$Json$Decode$string),
			A3(
				$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
				'searchText',
				$elm$json$Json$Decode$string,
				A3(
					$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
					'doneISO',
					$elm$json$Json$Decode$nullable($elm$json$Json$Decode$string),
					A3(
						$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
						'dueISO',
						$elm$json$Json$Decode$nullable($elm$json$Json$Decode$string),
						A3(
							$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
							'urgency',
							$elm$json$Json$Decode$float,
							A3(
								$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
								'waitingOn',
								$elm$json$Json$Decode$nullable($elm$json$Json$Decode$string),
								A3(
									$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
									'tags',
									$elm$json$Json$Decode$list($elm$json$Json$Decode$string),
									A3(
										$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
										'project',
										$elm$json$Json$Decode$nullable($elm$json$Json$Decode$string),
										A3(
											$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
											'annotations',
											$elm$json$Json$Decode$list($elm$json$Json$Decode$string),
											A3(
												$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
												'notes',
												$elm$json$Json$Decode$nullable($elm$json$Json$Decode$string),
												A3(
													$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
													'pills',
													$elm$json$Json$Decode$list($author$project$Catalog$pillDecoder),
													A3(
														$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
														'isActive',
														$elm$json$Json$Decode$bool,
														A3(
															$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
															'shortUuid',
															$elm$json$Json$Decode$string,
															A3(
																$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
																'uuid',
																$elm$json$Json$Decode$string,
																A3(
																	$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
																	'metaBits',
																	$elm$json$Json$Decode$list($elm$json$Json$Decode$string),
																	A3(
																		$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
																		'desc',
																		$elm$json$Json$Decode$string,
																		A3(
																			$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
																			'cardClass',
																			$elm$json$Json$Decode$string,
																			$elm$json$Json$Decode$succeed($author$project$Catalog$Task))))))))))))))))))));
var $author$project$Dashboard$inProgressDecoder = A3(
	$elm$json$Json$Decode$map2,
	$author$project$Dashboard$InProgress,
	A2($elm$json$Json$Decode$field, 'count', $elm$json$Json$Decode$int),
	A2(
		$elm$json$Json$Decode$field,
		'tasks',
		$elm$json$Json$Decode$list($author$project$Catalog$taskDecoder)));
var $author$project$Dashboard$payloadDecoder = A3(
	$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
	'counts',
	$elm$json$Json$Decode$dict($elm$json$Json$Decode$int),
	A3(
		$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
		'states',
		$elm$json$Json$Decode$dict(
			$elm$json$Json$Decode$list($author$project$Catalog$taskDecoder)),
		A3(
			$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
			'inProgress',
			$author$project$Dashboard$inProgressDecoder,
			A3(
				$NoRedInk$elm_json_decode_pipeline$Json$Decode$Pipeline$required,
				'dateStr',
				$elm$json$Json$Decode$string,
				$elm$json$Json$Decode$succeed($author$project$Dashboard$Payload)))));
var $author$project$Dashboard$fetchDashboard = $elm$http$Http$get(
	{
		ao: A2($elm$http$Http$expectJson, $author$project$Dashboard$GotModel, $author$project$Dashboard$payloadDecoder),
		aC: '/api/v1/dashboard'
	});
var $elm$core$Maybe$andThen = F2(
	function (callback, maybeValue) {
		if (!maybeValue.$) {
			var value = maybeValue.a;
			return callback(value);
		} else {
			return $elm$core$Maybe$Nothing;
		}
	});
var $elm$json$Json$Decode$decodeValue = _Json_run;
var $author$project$CatalogTable$Rows = function (a) {
	return {$: 0, a: a};
};
var $author$project$CatalogTable$defaultPageSize = $author$project$CatalogTable$Rows(5);
var $elm$core$List$filter = F2(
	function (isGood, list) {
		return A3(
			$elm$core$List$foldr,
			F2(
				function (x, xs) {
					return isGood(x) ? A2($elm$core$List$cons, x, xs) : xs;
				}),
			_List_Nil,
			list);
	});
var $elm$core$List$head = function (list) {
	if (list.b) {
		var x = list.a;
		var xs = list.b;
		return $elm$core$Maybe$Just(x);
	} else {
		return $elm$core$Maybe$Nothing;
	}
};
var $author$project$CatalogTable$pageSizeKey = function (size) {
	if (!size.$) {
		var n = size.a;
		return $elm$core$String$fromInt(n);
	} else {
		return 'all';
	}
};
var $author$project$CatalogTable$AllRows = {$: 1};
var $author$project$CatalogTable$pageSizes = _List_fromArray(
	[
		$author$project$CatalogTable$Rows(5),
		$author$project$CatalogTable$Rows(10),
		$author$project$CatalogTable$Rows(50),
		$author$project$CatalogTable$AllRows
	]);
var $author$project$CatalogTable$pageSizeFromKey = function (key) {
	return $elm$core$List$head(
		A2(
			$elm$core$List$filter,
			function (size) {
				return _Utils_eq(
					$author$project$CatalogTable$pageSizeKey(size),
					key);
			},
			$author$project$CatalogTable$pageSizes));
};
var $elm$core$Result$toMaybe = function (result) {
	if (!result.$) {
		var v = result.a;
		return $elm$core$Maybe$Just(v);
	} else {
		return $elm$core$Maybe$Nothing;
	}
};
var $elm$core$Maybe$withDefault = F2(
	function (_default, maybe) {
		if (!maybe.$) {
			var value = maybe.a;
			return value;
		} else {
			return _default;
		}
	});
var $author$project$Dashboard$storedPageSize = function (flags) {
	return A2(
		$elm$core$Maybe$withDefault,
		$author$project$CatalogTable$defaultPageSize,
		A2(
			$elm$core$Maybe$andThen,
			$author$project$CatalogTable$pageSizeFromKey,
			$elm$core$Result$toMaybe(
				A2(
					$elm$json$Json$Decode$decodeValue,
					A2($elm$json$Json$Decode$field, 'pageSize', $elm$json$Json$Decode$string),
					flags))));
};
var $author$project$Dashboard$init = function (flags) {
	return _Utils_Tuple2(
		$author$project$Dashboard$Loading(
			$author$project$Dashboard$storedPageSize(flags)),
		$author$project$Dashboard$fetchDashboard);
};
var $author$project$Dashboard$SetScopeOpen = function (a) {
	return {$: 6, a: a};
};
var $author$project$Dashboard$TableMsg = function (a) {
	return {$: 13, a: a};
};
var $elm$core$Platform$Sub$batch = _Platform_batch;
var $elm$json$Json$Decode$andThen = _Json_andThen;
var $elm$json$Json$Decode$fail = _Json_fail;
var $author$project$Ui$closeUnless = F2(
	function (close, keep) {
		return keep ? $elm$json$Json$Decode$fail('keep the panel open') : $elm$json$Json$Decode$succeed(close);
	});
var $elm$json$Json$Decode$lazy = function (thunk) {
	return A2(
		$elm$json$Json$Decode$andThen,
		thunk,
		$elm$json$Json$Decode$succeed(0));
};
var $elm$core$List$any = F2(
	function (isOkay, list) {
		any:
		while (true) {
			if (!list.b) {
				return false;
			} else {
				var x = list.a;
				var xs = list.b;
				if (isOkay(x)) {
					return true;
				} else {
					var $temp$isOkay = isOkay,
						$temp$list = xs;
					isOkay = $temp$isOkay;
					list = $temp$list;
					continue any;
				}
			}
		}
	});
var $elm$core$List$member = F2(
	function (x, xs) {
		return A2(
			$elm$core$List$any,
			function (a) {
				return _Utils_eq(a, x);
			},
			xs);
	});
var $elm$core$String$words = _String_words;
var $author$project$Ui$insidePanel = function (panelClass) {
	return A2(
		$elm$json$Json$Decode$andThen,
		function (classes) {
			return A2(
				$elm$core$List$member,
				panelClass,
				$elm$core$String$words(classes)) ? $elm$json$Json$Decode$succeed(true) : $elm$json$Json$Decode$oneOf(
				_List_fromArray(
					[
						A2(
						$elm$json$Json$Decode$field,
						'parentNode',
						$elm$json$Json$Decode$lazy(
							function (_v0) {
								return $author$project$Ui$insidePanel(panelClass);
							})),
						$elm$json$Json$Decode$succeed(false)
					]));
		},
		A2(
			$elm$json$Json$Decode$field,
			'className',
			$elm$json$Json$Decode$oneOf(
				_List_fromArray(
					[
						$elm$json$Json$Decode$string,
						$elm$json$Json$Decode$succeed('')
					]))));
};
var $elm$core$Basics$neq = _Utils_notEqual;
var $elm$browser$Browser$Events$Document = 0;
var $elm$browser$Browser$Events$MySub = F3(
	function (a, b, c) {
		return {$: 0, a: a, b: b, c: c};
	});
var $elm$browser$Browser$Events$State = F2(
	function (subs, pids) {
		return {a5: pids, bt: subs};
	});
var $elm$browser$Browser$Events$init = $elm$core$Task$succeed(
	A2($elm$browser$Browser$Events$State, _List_Nil, $elm$core$Dict$empty));
var $elm$browser$Browser$Events$nodeToKey = function (node) {
	if (!node) {
		return 'd_';
	} else {
		return 'w_';
	}
};
var $elm$browser$Browser$Events$addKey = function (sub) {
	var node = sub.a;
	var name = sub.b;
	return _Utils_Tuple2(
		_Utils_ap(
			$elm$browser$Browser$Events$nodeToKey(node),
			name),
		sub);
};
var $elm$core$Dict$foldl = F3(
	function (func, acc, dict) {
		foldl:
		while (true) {
			if (dict.$ === -2) {
				return acc;
			} else {
				var key = dict.b;
				var value = dict.c;
				var left = dict.d;
				var right = dict.e;
				var $temp$func = func,
					$temp$acc = A3(
					func,
					key,
					value,
					A3($elm$core$Dict$foldl, func, acc, left)),
					$temp$dict = right;
				func = $temp$func;
				acc = $temp$acc;
				dict = $temp$dict;
				continue foldl;
			}
		}
	});
var $elm$core$Dict$merge = F6(
	function (leftStep, bothStep, rightStep, leftDict, rightDict, initialResult) {
		var stepState = F3(
			function (rKey, rValue, _v0) {
				stepState:
				while (true) {
					var list = _v0.a;
					var result = _v0.b;
					if (!list.b) {
						return _Utils_Tuple2(
							list,
							A3(rightStep, rKey, rValue, result));
					} else {
						var _v2 = list.a;
						var lKey = _v2.a;
						var lValue = _v2.b;
						var rest = list.b;
						if (_Utils_cmp(lKey, rKey) < 0) {
							var $temp$rKey = rKey,
								$temp$rValue = rValue,
								$temp$_v0 = _Utils_Tuple2(
								rest,
								A3(leftStep, lKey, lValue, result));
							rKey = $temp$rKey;
							rValue = $temp$rValue;
							_v0 = $temp$_v0;
							continue stepState;
						} else {
							if (_Utils_cmp(lKey, rKey) > 0) {
								return _Utils_Tuple2(
									list,
									A3(rightStep, rKey, rValue, result));
							} else {
								return _Utils_Tuple2(
									rest,
									A4(bothStep, lKey, lValue, rValue, result));
							}
						}
					}
				}
			});
		var _v3 = A3(
			$elm$core$Dict$foldl,
			stepState,
			_Utils_Tuple2(
				$elm$core$Dict$toList(leftDict),
				initialResult),
			rightDict);
		var leftovers = _v3.a;
		var intermediateResult = _v3.b;
		return A3(
			$elm$core$List$foldl,
			F2(
				function (_v4, result) {
					var k = _v4.a;
					var v = _v4.b;
					return A3(leftStep, k, v, result);
				}),
			intermediateResult,
			leftovers);
	});
var $elm$browser$Browser$Events$Event = F2(
	function (key, event) {
		return {aL: event, aY: key};
	});
var $elm$browser$Browser$Events$spawn = F3(
	function (router, key, _v0) {
		var node = _v0.a;
		var name = _v0.b;
		var actualNode = function () {
			if (!node) {
				return _Browser_doc;
			} else {
				return _Browser_window;
			}
		}();
		return A2(
			$elm$core$Task$map,
			function (value) {
				return _Utils_Tuple2(key, value);
			},
			A3(
				_Browser_on,
				actualNode,
				name,
				function (event) {
					return A2(
						$elm$core$Platform$sendToSelf,
						router,
						A2($elm$browser$Browser$Events$Event, key, event));
				}));
	});
var $elm$core$Dict$union = F2(
	function (t1, t2) {
		return A3($elm$core$Dict$foldl, $elm$core$Dict$insert, t2, t1);
	});
var $elm$browser$Browser$Events$onEffects = F3(
	function (router, subs, state) {
		var stepRight = F3(
			function (key, sub, _v6) {
				var deads = _v6.a;
				var lives = _v6.b;
				var news = _v6.c;
				return _Utils_Tuple3(
					deads,
					lives,
					A2(
						$elm$core$List$cons,
						A3($elm$browser$Browser$Events$spawn, router, key, sub),
						news));
			});
		var stepLeft = F3(
			function (_v4, pid, _v5) {
				var deads = _v5.a;
				var lives = _v5.b;
				var news = _v5.c;
				return _Utils_Tuple3(
					A2($elm$core$List$cons, pid, deads),
					lives,
					news);
			});
		var stepBoth = F4(
			function (key, pid, _v2, _v3) {
				var deads = _v3.a;
				var lives = _v3.b;
				var news = _v3.c;
				return _Utils_Tuple3(
					deads,
					A3($elm$core$Dict$insert, key, pid, lives),
					news);
			});
		var newSubs = A2($elm$core$List$map, $elm$browser$Browser$Events$addKey, subs);
		var _v0 = A6(
			$elm$core$Dict$merge,
			stepLeft,
			stepBoth,
			stepRight,
			state.a5,
			$elm$core$Dict$fromList(newSubs),
			_Utils_Tuple3(_List_Nil, $elm$core$Dict$empty, _List_Nil));
		var deadPids = _v0.a;
		var livePids = _v0.b;
		var makeNewPids = _v0.c;
		return A2(
			$elm$core$Task$andThen,
			function (pids) {
				return $elm$core$Task$succeed(
					A2(
						$elm$browser$Browser$Events$State,
						newSubs,
						A2(
							$elm$core$Dict$union,
							livePids,
							$elm$core$Dict$fromList(pids))));
			},
			A2(
				$elm$core$Task$andThen,
				function (_v1) {
					return $elm$core$Task$sequence(makeNewPids);
				},
				$elm$core$Task$sequence(
					A2($elm$core$List$map, $elm$core$Process$kill, deadPids))));
	});
var $elm$browser$Browser$Events$onSelfMsg = F3(
	function (router, _v0, state) {
		var event = _v0.aL;
		var key = _v0.aY;
		var toMessage = function (_v2) {
			var subKey = _v2.a;
			var _v3 = _v2.b;
			var node = _v3.a;
			var name = _v3.b;
			var decoder = _v3.c;
			return _Utils_eq(subKey, key) ? A2(_Browser_decodeEvent, decoder, event) : $elm$core$Maybe$Nothing;
		};
		var messages = A2($elm$core$List$filterMap, toMessage, state.bt);
		return A2(
			$elm$core$Task$andThen,
			function (_v1) {
				return $elm$core$Task$succeed(state);
			},
			$elm$core$Task$sequence(
				A2(
					$elm$core$List$map,
					$elm$core$Platform$sendToApp(router),
					messages)));
	});
var $elm$browser$Browser$Events$subMap = F2(
	function (func, _v0) {
		var node = _v0.a;
		var name = _v0.b;
		var decoder = _v0.c;
		return A3(
			$elm$browser$Browser$Events$MySub,
			node,
			name,
			A2($elm$json$Json$Decode$map, func, decoder));
	});
_Platform_effectManagers['Browser.Events'] = _Platform_createManager($elm$browser$Browser$Events$init, $elm$browser$Browser$Events$onEffects, $elm$browser$Browser$Events$onSelfMsg, 0, $elm$browser$Browser$Events$subMap);
var $elm$browser$Browser$Events$subscription = _Platform_leaf('Browser.Events');
var $elm$browser$Browser$Events$on = F3(
	function (node, name, decoder) {
		return $elm$browser$Browser$Events$subscription(
			A3($elm$browser$Browser$Events$MySub, node, name, decoder));
	});
var $elm$browser$Browser$Events$onKeyDown = A2($elm$browser$Browser$Events$on, 0, 'keydown');
var $elm$browser$Browser$Events$onMouseDown = A2($elm$browser$Browser$Events$on, 0, 'mousedown');
var $author$project$Ui$closeOnOutside = F2(
	function (panelClass, close) {
		return $elm$core$Platform$Sub$batch(
			_List_fromArray(
				[
					$elm$browser$Browser$Events$onMouseDown(
					A2(
						$elm$json$Json$Decode$andThen,
						$author$project$Ui$closeUnless(close),
						A2(
							$elm$json$Json$Decode$field,
							'target',
							$author$project$Ui$insidePanel(panelClass)))),
					$elm$browser$Browser$Events$onKeyDown(
					A2(
						$elm$json$Json$Decode$andThen,
						function (key) {
							return A2($author$project$Ui$closeUnless, close, key !== 'Escape');
						},
						A2($elm$json$Json$Decode$field, 'key', $elm$json$Json$Decode$string)))
				]));
	});
var $author$project$ProjectScope$panelClass = 'project-scope';
var $author$project$ProjectScope$closeOn = $author$project$Ui$closeOnOutside($author$project$ProjectScope$panelClass);
var $elm$core$Platform$Sub$map = _Platform_map;
var $elm$core$Platform$Sub$none = $elm$core$Platform$Sub$batch(_List_Nil);
var $author$project$CatalogTable$CopyDone = function (a) {
	return {$: 15, a: a};
};
var $author$project$CatalogTable$copyDone = _Platform_incomingPort('copyDone', $elm$json$Json$Decode$string);
var $author$project$CatalogTable$subscriptions = $author$project$CatalogTable$copyDone($author$project$CatalogTable$CopyDone);
var $author$project$Dashboard$subscriptions = function (model) {
	return $elm$core$Platform$Sub$batch(
		_List_fromArray(
			[
				A2($elm$core$Platform$Sub$map, $author$project$Dashboard$TableMsg, $author$project$CatalogTable$subscriptions),
				function () {
				if (model.$ === 2) {
					var state = model.a;
					return state.d.Y ? $author$project$ProjectScope$closeOn(
						$author$project$Dashboard$SetScopeOpen(false)) : $elm$core$Platform$Sub$none;
				} else {
					return $elm$core$Platform$Sub$none;
				}
			}()
			]));
};
var $author$project$Dashboard$Failed = function (a) {
	return {$: 1, a: a};
};
var $author$project$Dashboard$Loaded = function (a) {
	return {$: 2, a: a};
};
var $author$project$CatalogTable$NoRowUi = {$: 0};
var $author$project$CatalogTable$init = {l: $author$project$CatalogTable$NoRowUi, af: $elm$core$Maybe$Nothing, C: $elm$core$Maybe$Nothing, F: $elm$core$Maybe$Nothing, u: $elm$core$Maybe$Nothing, q: $author$project$CatalogTable$NoRowUi, r: $author$project$CatalogTable$NoRowUi};
var $author$project$Dashboard$defaultState = 'next';
var $elm$core$Set$Set_elm_builtin = $elm$core$Basics$identity;
var $elm$core$Set$empty = $elm$core$Dict$empty;
var $author$project$ProjectScope$empty = {s: $elm$core$Set$empty, o: $elm$core$Set$empty};
var $author$project$Dashboard$initialView = function (pageSize) {
	return {H: $elm$core$Dict$empty, al: pageSize, A: $elm$core$Dict$empty, y: $author$project$ProjectScope$empty, Y: false, f: $author$project$Dashboard$defaultState};
};
var $author$project$Dashboard$freshState = F2(
	function (pageSize, payload) {
		return {
			N: payload.N,
			G: payload.G,
			J: payload.J,
			k: payload.k,
			p: $author$project$CatalogTable$init,
			d: $author$project$Dashboard$initialView(pageSize)
		};
	});
var $author$project$Api$httpErrorLabel = function (err) {
	switch (err.$) {
		case 3:
			var code = err.a;
			return 'Request failed (' + ($elm$core$String$fromInt(code) + ')');
		case 4:
			var detail = err.a;
			return 'Unexpected response: ' + detail;
		case 1:
			return 'Request timed out';
		case 2:
			return 'Network error';
		default:
			var url = err.a;
			return 'Bad URL: ' + url;
	}
};
var $elm$core$Platform$Cmd$batch = _Platform_batch;
var $elm$core$Platform$Cmd$none = $elm$core$Platform$Cmd$batch(_List_Nil);
var $author$project$CatalogTable$settle = function (model) {
	return _Utils_update(
		model,
		{l: $author$project$CatalogTable$NoRowUi, C: $elm$core$Maybe$Nothing, u: $elm$core$Maybe$Nothing, q: $author$project$CatalogTable$NoRowUi, r: $author$project$CatalogTable$NoRowUi});
};
var $author$project$Ui$warn = function (message) {
	return {aj: message, am: 'warn'};
};
var $author$project$Dashboard$tableBanner = F2(
	function (state, message) {
		var t = state.p;
		return _Utils_update(
			state,
			{
				p: _Utils_update(
					t,
					{
						af: $elm$core$Maybe$Just(
							$author$project$Ui$warn(message)),
						C: $elm$core$Maybe$Nothing
					})
			});
	});
var $elm$core$Basics$always = F2(
	function (a, _v0) {
		return a;
	});
var $elm$core$Platform$Cmd$map = _Platform_map;
var $author$project$CatalogTable$rankSort = 'rank';
var $author$project$CatalogTable$defaultSort = $author$project$CatalogTable$rankSort;
var $author$project$CatalogTable$defaultFilters = {v: $elm$core$Maybe$Nothing, au: '', Z: $author$project$CatalogTable$defaultSort, bu: $elm$core$Maybe$Nothing};
var $author$project$Dashboard$activeFilters = function (v) {
	return A2(
		$elm$core$Maybe$withDefault,
		$author$project$CatalogTable$defaultFilters,
		A2($elm$core$Dict$get, v.f, v.H));
};
var $author$project$Dashboard$mapView = F2(
	function (f, state) {
		return _Utils_update(
			state,
			{
				d: f(state.d)
			});
	});
var $author$project$Dashboard$toFirstPage = $author$project$Dashboard$mapView(
	function (v) {
		return _Utils_update(
			v,
			{
				A: A2($elm$core$Dict$remove, v.f, v.A)
			});
	});
var $author$project$Dashboard$mapFilters = F2(
	function (f, state) {
		return $author$project$Dashboard$toFirstPage(
			A2(
				$author$project$Dashboard$mapView,
				function (v) {
					return _Utils_update(
						v,
						{
							H: A3(
								$elm$core$Dict$insert,
								v.f,
								f(
									$author$project$Dashboard$activeFilters(v)),
								v.H)
						});
				},
				state));
	});
var $author$project$Dashboard$mapScope = function (f) {
	return $author$project$Dashboard$mapView(
		function (v) {
			return _Utils_update(
				v,
				{
					A: $elm$core$Dict$empty,
					y: f(v.y)
				});
		});
};
var $author$project$Dashboard$nonEmpty = function (raw) {
	return (raw === '') ? $elm$core$Maybe$Nothing : $elm$core$Maybe$Just(raw);
};
var $author$project$Dashboard$Reloaded = function (a) {
	return {$: 1, a: a};
};
var $author$project$Dashboard$reload = $elm$http$Http$get(
	{
		ao: A2($elm$http$Http$expectJson, $author$project$Dashboard$Reloaded, $author$project$Dashboard$payloadDecoder),
		aC: '/api/v1/dashboard'
	});
var $author$project$Dashboard$resetFilters = function (state) {
	return $author$project$Dashboard$toFirstPage(
		A2(
			$author$project$Dashboard$mapView,
			function (v) {
				return _Utils_update(
					v,
					{
						H: A2($elm$core$Dict$remove, v.f, v.H)
					});
			},
			state));
};
var $elm$json$Json$Encode$string = _Json_wrap;
var $author$project$Dashboard$savePageSize = _Platform_outgoingPort('savePageSize', $elm$json$Json$Encode$string);
var $author$project$Catalog$distinct = A2(
	$elm$core$List$foldl,
	F2(
		function (x, acc) {
			return A2($elm$core$List$member, x, acc) ? acc : A2($elm$core$List$cons, x, acc);
		}),
	_List_Nil);
var $elm$core$List$sortBy = _List_sortBy;
var $elm$core$List$sort = function (xs) {
	return A2($elm$core$List$sortBy, $elm$core$Basics$identity, xs);
};
var $author$project$Catalog$projectOptions = function (tasks) {
	return {
		ai: A2(
			$elm$core$List$any,
			function (t) {
				return _Utils_eq(t.v, $elm$core$Maybe$Nothing);
			},
			tasks),
		ak: $elm$core$List$sort(
			$author$project$Catalog$distinct(
				A2(
					$elm$core$List$filterMap,
					function ($) {
						return $.v;
					},
					tasks)))
	};
};
var $author$project$Dashboard$allState = 'all';
var $elm$core$List$append = F2(
	function (xs, ys) {
		if (!ys.b) {
			return xs;
		} else {
			return A3($elm$core$List$foldr, $elm$core$List$cons, ys, xs);
		}
	});
var $elm$core$List$concat = function (lists) {
	return A3($elm$core$List$foldr, $elm$core$List$append, _List_Nil, lists);
};
var $elm$core$List$concatMap = F2(
	function (f, list) {
		return $elm$core$List$concat(
			A2($elm$core$List$map, f, list));
	});
var $author$project$Dashboard$states = _List_fromArray(
	['inbox', 'next', 'waiting', 'someday', 'tickler']);
var $author$project$Dashboard$bucketRows = F2(
	function (s, byState) {
		return _Utils_eq(s, $author$project$Dashboard$allState) ? A2(
			$elm$core$List$concatMap,
			function (k) {
				return A2(
					$elm$core$Maybe$withDefault,
					_List_Nil,
					A2($elm$core$Dict$get, k, byState));
			},
			$author$project$Dashboard$states) : A2(
			$elm$core$Maybe$withDefault,
			_List_Nil,
			A2($elm$core$Dict$get, s, byState));
	});
var $author$project$Catalog$noProject = '__none__';
var $author$project$ProjectScope$covers = F2(
	function (choice, project) {
		if (project.$ === 1) {
			return _Utils_eq(choice, $author$project$Catalog$noProject);
		} else {
			var p = project.a;
			return _Utils_eq(p, choice) || A2($elm$core$String$startsWith, choice + '.', p);
		}
	});
var $elm$core$Set$foldl = F3(
	function (func, initialState, _v0) {
		var dict = _v0;
		return A3(
			$elm$core$Dict$foldl,
			F3(
				function (key, _v1, state) {
					return A2(func, key, state);
				}),
			initialState,
			dict);
	});
var $elm$core$Dict$isEmpty = function (dict) {
	if (dict.$ === -2) {
		return true;
	} else {
		return false;
	}
};
var $elm$core$Set$isEmpty = function (_v0) {
	var dict = _v0;
	return $elm$core$Dict$isEmpty(dict);
};
var $elm$core$Basics$not = _Basics_not;
var $author$project$ProjectScope$matches = F2(
	function (scope, task) {
		var covered = A2(
			$elm$core$Set$foldl,
			F2(
				function (choice, found) {
					return found || A2($author$project$ProjectScope$covers, choice, task.v);
				}),
			false);
		return ($elm$core$Set$isEmpty(scope.o) || covered(scope.o)) && (!covered(scope.s));
	});
var $author$project$Dashboard$rowsForState = F3(
	function (scope, s, byState) {
		return A2(
			$elm$core$List$filter,
			$author$project$ProjectScope$matches(scope),
			A2($author$project$Dashboard$bucketRows, s, byState));
	});
var $author$project$Catalog$effectiveProject = F2(
	function (viewProject, opts) {
		if (!viewProject.$) {
			var p = viewProject.a;
			return _Utils_eq(p, $author$project$Catalog$noProject) ? (opts.ai ? $elm$core$Maybe$Just($author$project$Catalog$noProject) : $elm$core$Maybe$Nothing) : (A2($elm$core$List$member, p, opts.ak) ? $elm$core$Maybe$Just(p) : $elm$core$Maybe$Nothing);
		} else {
			return $elm$core$Maybe$Nothing;
		}
	});
var $author$project$Catalog$effectiveTag = F2(
	function (viewTag, tags) {
		if (!viewTag.$) {
			var t = viewTag.a;
			return A2($elm$core$List$member, t, tags) ? $elm$core$Maybe$Just(t) : $elm$core$Maybe$Nothing;
		} else {
			return $elm$core$Maybe$Nothing;
		}
	});
var $elm$core$Basics$composeL = F3(
	function (g, f, x) {
		return g(
			f(x));
	});
var $elm$core$List$all = F2(
	function (isOkay, list) {
		return !A2(
			$elm$core$List$any,
			A2($elm$core$Basics$composeL, $elm$core$Basics$not, isOkay),
			list);
	});
var $author$project$Catalog$fuzzyBudget = function (n) {
	return (n <= 3) ? 0 : ((n <= 6) ? 1 : 2);
};
var $elm$core$Basics$min = F2(
	function (x, y) {
		return (_Utils_cmp(x, y) < 0) ? x : y;
	});
var $elm$core$Tuple$pair = F2(
	function (a, b) {
		return _Utils_Tuple2(a, b);
	});
var $elm$core$String$foldr = _String_foldr;
var $elm$core$String$toList = function (string) {
	return A3($elm$core$String$foldr, $elm$core$List$cons, _List_Nil, string);
};
var $author$project$Catalog$levenshtein = F2(
	function (a, b) {
		var bChars = $elm$core$String$toList(b);
		var rowStep = F2(
			function (ca, prevRow) {
				if (!prevRow.b) {
					return _List_Nil;
				} else {
					var topLeft = prevRow.a;
					var prevRest = prevRow.b;
					var step = F2(
						function (_v3, _v4) {
							var bc = _v3.a;
							var above = _v3.b;
							var left = _v4.a;
							var diag = _v4.b;
							var acc = _v4.c;
							var cost = _Utils_eq(bc, ca) ? 0 : 1;
							var cell = A2(
								$elm$core$Basics$min,
								A2($elm$core$Basics$min, left + 1, above + 1),
								diag + cost);
							return _Utils_Tuple3(
								cell,
								above,
								A2($elm$core$List$cons, cell, acc));
						});
					var iVal = topLeft + 1;
					var _v2 = A3(
						$elm$core$List$foldl,
						step,
						_Utils_Tuple3(iVal, topLeft, _List_Nil),
						A3($elm$core$List$map2, $elm$core$Tuple$pair, bChars, prevRest));
					var revCells = _v2.c;
					return A2(
						$elm$core$List$cons,
						iVal,
						$elm$core$List$reverse(revCells));
				}
			});
		var finalRow = A3(
			$elm$core$List$foldl,
			rowStep,
			A2(
				$elm$core$List$range,
				0,
				$elm$core$List$length(bChars)),
			$elm$core$String$toList(a));
		return A3(
			$elm$core$List$foldl,
			F2(
				function (x, _v0) {
					return x;
				}),
			0,
			finalRow);
	});
var $author$project$Catalog$termMatches = F2(
	function (term, haystack) {
		if (A2($elm$core$String$contains, term, haystack)) {
			return true;
		} else {
			var budget = $author$project$Catalog$fuzzyBudget(
				$elm$core$String$length(term));
			return (budget > 0) && A2(
				$elm$core$List$any,
				function (word) {
					return _Utils_cmp(
						A2($author$project$Catalog$levenshtein, term, word),
						budget) < 1;
				},
				$elm$core$String$words(haystack));
		}
	});
var $elm$core$String$toLower = _String_toLower;
var $author$project$Catalog$queryMatches = F2(
	function (raw, haystack) {
		return A2(
			$elm$core$List$all,
			function (term) {
				return A2($author$project$Catalog$termMatches, term, haystack);
			},
			$elm$core$String$words(
				$elm$core$String$toLower(raw)));
	});
var $elm$core$String$trim = _String_trim;
var $author$project$Catalog$filterByQuery = F2(
	function (raw, list) {
		return ($elm$core$String$trim(raw) === '') ? list : A2(
			$elm$core$List$filter,
			function (t) {
				return A2($author$project$Catalog$queryMatches, raw, t.bk);
			},
			list);
	});
var $author$project$Catalog$applyFilters = F4(
	function (v, opts, tags, list) {
		var byProject = function () {
			var _v1 = A2($author$project$Catalog$effectiveProject, v.v, opts);
			if (!_v1.$) {
				var p = _v1.a;
				return _Utils_eq(p, $author$project$Catalog$noProject) ? A2(
					$elm$core$List$filter,
					function (t) {
						return _Utils_eq(t.v, $elm$core$Maybe$Nothing);
					},
					list) : A2(
					$elm$core$List$filter,
					function (t) {
						return _Utils_eq(
							t.v,
							$elm$core$Maybe$Just(p));
					},
					list);
			} else {
				return list;
			}
		}();
		var byTag = function () {
			var _v0 = A2($author$project$Catalog$effectiveTag, v.bu, tags);
			if (!_v0.$) {
				var t = _v0.a;
				return A2(
					$elm$core$List$filter,
					function (task) {
						return A2($elm$core$List$member, t, task.cj);
					},
					byProject);
			} else {
				return byProject;
			}
		}();
		return A2($author$project$Catalog$filterByQuery, v.au, byTag);
	});
var $elm$core$List$sortWith = _List_sortWith;
var $author$project$Catalog$compareMaybeLast = F2(
	function (a, b) {
		var _v0 = _Utils_Tuple2(a, b);
		if (_v0.a.$ === 1) {
			if (_v0.b.$ === 1) {
				var _v1 = _v0.a;
				var _v2 = _v0.b;
				return 1;
			} else {
				var _v3 = _v0.a;
				return 2;
			}
		} else {
			if (_v0.b.$ === 1) {
				var _v4 = _v0.b;
				return 0;
			} else {
				var x = _v0.a.a;
				var y = _v0.b.a;
				return A2($elm$core$Basics$compare, x, y);
			}
		}
	});
var $author$project$Catalog$sortByUrgency = F2(
	function (a, b) {
		return A2($elm$core$Basics$compare, b.aB, a.aB);
	});
var $author$project$Catalog$sortByDue = F2(
	function (a, b) {
		return _Utils_eq(a.W, b.W) ? A2($author$project$Catalog$sortByUrgency, a, b) : A2($author$project$Catalog$compareMaybeLast, a.W, b.W);
	});
var $author$project$Catalog$sortByProject = F2(
	function (a, b) {
		return _Utils_eq(a.v, b.v) ? A2($author$project$Catalog$sortByUrgency, a, b) : A2($author$project$Catalog$compareMaybeLast, a.v, b.v);
	});
var $author$project$Catalog$byUrgencyThenUuid = F2(
	function (a, b) {
		var _v0 = A2($author$project$Catalog$sortByUrgency, a, b);
		if (_v0 === 1) {
			return A2($elm$core$Basics$compare, a.ac, b.ac);
		} else {
			var order = _v0;
			return order;
		}
	});
var $author$project$Catalog$sortByRank = F2(
	function (a, b) {
		var _v0 = _Utils_Tuple2(a.av, b.av);
		if (!_v0.a.$) {
			if (!_v0.b.$) {
				var ra = _v0.a.a;
				var rb = _v0.b.a;
				return _Utils_eq(ra, rb) ? A2($author$project$Catalog$byUrgencyThenUuid, a, b) : A2($elm$core$Basics$compare, ra, rb);
			} else {
				var _v1 = _v0.b;
				return 0;
			}
		} else {
			if (!_v0.b.$) {
				var _v2 = _v0.a;
				return 2;
			} else {
				var _v3 = _v0.a;
				var _v4 = _v0.b;
				return A2($author$project$Catalog$byUrgencyThenUuid, a, b);
			}
		}
	});
var $author$project$CatalogTable$sorterFor = function (sort) {
	switch (sort) {
		case 'project':
			return $author$project$Catalog$sortByProject;
		case 'urgency':
			return $author$project$Catalog$sortByUrgency;
		case 'rank':
			return $author$project$Catalog$sortByRank;
		default:
			return $author$project$Catalog$sortByDue;
	}
};
var $author$project$CatalogTable$selectRows = F4(
	function (f, opts, tags, rows) {
		return A2(
			$elm$core$List$sortWith,
			$author$project$CatalogTable$sorterFor(f.Z),
			A4($author$project$Catalog$applyFilters, f, opts, tags, rows));
	});
var $author$project$Catalog$stateTags = _List_fromArray(
	['in', 'next', 'waiting', 'someday', 'reference']);
var $author$project$Catalog$tagOptions = function (tasks) {
	return $elm$core$List$sort(
		$author$project$Catalog$distinct(
			A2(
				$elm$core$List$filter,
				function (t) {
					return !A2($elm$core$List$member, t, $author$project$Catalog$stateTags);
				},
				A2(
					$elm$core$List$concatMap,
					function ($) {
						return $.cj;
					},
					tasks))));
};
var $author$project$Dashboard$catalogRows = function (state) {
	var rows = A3($author$project$Dashboard$rowsForState, state.d.y, state.d.f, state.k);
	return A4(
		$author$project$CatalogTable$selectRows,
		$author$project$Dashboard$activeFilters(state.d),
		$author$project$Catalog$projectOptions(rows),
		$author$project$Catalog$tagOptions(rows),
		rows);
};
var $elm$core$Dict$map = F2(
	function (func, dict) {
		if (dict.$ === -2) {
			return $elm$core$Dict$RBEmpty_elm_builtin;
		} else {
			var color = dict.a;
			var key = dict.b;
			var value = dict.c;
			var left = dict.d;
			var right = dict.e;
			return A5(
				$elm$core$Dict$RBNode_elm_builtin,
				color,
				key,
				A2(func, key, value),
				A2($elm$core$Dict$map, func, left),
				A2($elm$core$Dict$map, func, right));
		}
	});
var $author$project$CatalogTable$movedRanks = F3(
	function (uuid, placement, shown) {
		var place = function (t) {
			if (!placement.$) {
				var anchor = placement.a;
				return _Utils_eq(t.ac, anchor) ? _List_fromArray(
					[uuid, t.ac]) : _List_fromArray(
					[t.ac]);
			} else {
				var anchor = placement.a;
				return _Utils_eq(t.ac, anchor) ? _List_fromArray(
					[t.ac, uuid]) : _List_fromArray(
					[t.ac]);
			}
		};
		var ranks = $elm$core$Dict$fromList(
			A2(
				$elm$core$List$indexedMap,
				F2(
					function (i, id) {
						return _Utils_Tuple2(id, i);
					}),
				A2(
					$elm$core$List$concatMap,
					place,
					A2(
						$elm$core$List$filter,
						function (t) {
							return !_Utils_eq(t.ac, uuid);
						},
						shown))));
		return function (t) {
			var _v0 = A2($elm$core$Dict$get, t.ac, ranks);
			if (!_v0.$) {
				var r = _v0.a;
				return _Utils_update(
					t,
					{
						av: $elm$core$Maybe$Just(r)
					});
			} else {
				return t;
			}
		};
	});
var $author$project$Dashboard$showMove = F3(
	function (uuid, placement, state) {
		var renumber = A3(
			$author$project$CatalogTable$movedRanks,
			uuid,
			placement,
			$author$project$Dashboard$catalogRows(state));
		return _Utils_update(
			state,
			{
				k: A2(
					$elm$core$Dict$map,
					F2(
						function (_v0, rows) {
							return A2($elm$core$List$map, renumber, rows);
						}),
					state.k)
			});
	});
var $elm$core$Set$remove = F2(
	function (key, _v0) {
		var dict = _v0;
		return A2($elm$core$Dict$remove, key, dict);
	});
var $elm$core$Set$insert = F2(
	function (key, _v0) {
		var dict = _v0;
		return A3($elm$core$Dict$insert, key, 0, dict);
	});
var $elm$core$Dict$member = F2(
	function (key, dict) {
		var _v0 = A2($elm$core$Dict$get, key, dict);
		if (!_v0.$) {
			return true;
		} else {
			return false;
		}
	});
var $elm$core$Set$member = F2(
	function (key, _v0) {
		var dict = _v0;
		return A2($elm$core$Dict$member, key, dict);
	});
var $author$project$ProjectScope$toggle = F2(
	function (x, set) {
		return A2($elm$core$Set$member, x, set) ? A2($elm$core$Set$remove, x, set) : A2($elm$core$Set$insert, x, set);
	});
var $author$project$ProjectScope$toggleHidden = F2(
	function (project, scope) {
		return {
			s: A2($author$project$ProjectScope$toggle, project, scope.s),
			o: A2($elm$core$Set$remove, project, scope.o)
		};
	});
var $author$project$ProjectScope$toggleOnly = F2(
	function (project, scope) {
		return {
			s: A2($elm$core$Set$remove, project, scope.s),
			o: A2($author$project$ProjectScope$toggle, project, scope.o)
		};
	});
var $author$project$Catalog$Copied = 1;
var $author$project$Catalog$Copying = 0;
var $author$project$CatalogTable$Extra = F2(
	function (a, b) {
		return {$: 2, a: a, b: b};
	});
var $author$project$CatalogTable$None = {$: 0};
var $author$project$CatalogTable$Reload = {$: 1};
var $author$project$CatalogTable$Reordered = F2(
	function (a, b) {
		return {$: 3, a: a, b: b};
	});
var $author$project$CatalogTable$Wrote = function (a) {
	return {$: 13, a: a};
};
var $elm$json$Json$Encode$object = function (pairs) {
	return _Json_wrap(
		A3(
			$elm$core$List$foldl,
			F2(
				function (_v0, obj) {
					var k = _v0.a;
					var v = _v0.b;
					return A3(_Json_addField, k, v, obj);
				}),
			_Json_emptyObject(0),
			pairs));
};
var $elm$http$Http$expectBytesResponse = F2(
	function (toMsg, toResult) {
		return A3(
			_Http_expect,
			'arraybuffer',
			_Http_toDataView,
			A2($elm$core$Basics$composeR, toResult, toMsg));
	});
var $elm$http$Http$expectWhatever = function (toMsg) {
	return A2(
		$elm$http$Http$expectBytesResponse,
		toMsg,
		$elm$http$Http$resolve(
			function (_v0) {
				return $elm$core$Result$Ok(0);
			}));
};
var $elm$http$Http$jsonBody = function (value) {
	return A2(
		_Http_pair,
		'application/json',
		A2($elm$json$Json$Encode$encode, 0, value));
};
var $elm$http$Http$post = function (r) {
	return $elm$http$Http$request(
		{aG: r.aG, ao: r.ao, bW: _List_Nil, b1: 'POST', cl: $elm$core$Maybe$Nothing, cp: $elm$core$Maybe$Nothing, aC: r.aC});
};
var $author$project$Api$postAction = F3(
	function (toMsg, url, body) {
		return $elm$http$Http$post(
			{
				aG: $elm$http$Http$jsonBody(body),
				ao: $elm$http$Http$expectWhatever(toMsg),
				aC: url
			});
	});
var $author$project$Api$taskUrl = function (id) {
	return '/api/v1/tasks/' + id;
};
var $author$project$Api$completeTask = F2(
	function (toMsg, id) {
		return A3(
			$author$project$Api$postAction,
			toMsg,
			$author$project$Api$taskUrl(id) + '/complete',
			$elm$json$Json$Encode$object(_List_Nil));
	});
var $author$project$Api$patchTask = F3(
	function (toMsg, id, body) {
		return $elm$http$Http$request(
			{
				aG: $elm$http$Http$jsonBody(body),
				ao: $elm$http$Http$expectWhatever(toMsg),
				bW: _List_Nil,
				b1: 'PATCH',
				cl: $elm$core$Maybe$Nothing,
				cp: $elm$core$Maybe$Nothing,
				aC: $author$project$Api$taskUrl(id)
			});
	});
var $author$project$CatalogTable$reBucket = F2(
	function (uuid, status) {
		return A3(
			$author$project$Api$patchTask,
			$author$project$CatalogTable$Wrote,
			uuid,
			$elm$json$Json$Encode$object(
				_List_fromArray(
					[
						_Utils_Tuple2(
						'status',
						$elm$json$Json$Encode$string(status))
					])));
	});
var $author$project$Api$startTask = F2(
	function (toMsg, id) {
		return A3(
			$author$project$Api$postAction,
			toMsg,
			$author$project$Api$taskUrl(id) + '/start',
			$elm$json$Json$Encode$object(_List_Nil));
	});
var $author$project$Api$stopTask = F2(
	function (toMsg, id) {
		return A3(
			$author$project$Api$postAction,
			toMsg,
			$author$project$Api$taskUrl(id) + '/stop',
			$elm$json$Json$Encode$object(_List_Nil));
	});
var $author$project$CatalogTable$actionCmd = F2(
	function (uuid, action) {
		switch (action) {
			case 'done':
				return A2($author$project$Api$completeTask, $author$project$CatalogTable$Wrote, uuid);
			case 'start':
				return A2($author$project$Api$startTask, $author$project$CatalogTable$Wrote, uuid);
			case 'stop':
				return A2($author$project$Api$stopTask, $author$project$CatalogTable$Wrote, uuid);
			case 'someday':
				return A2($author$project$CatalogTable$reBucket, uuid, 'someday');
			case 'next':
				return A2($author$project$CatalogTable$reBucket, uuid, 'next');
			default:
				return $elm$core$Platform$Cmd$none;
		}
	});
var $elm$core$Maybe$map = F2(
	function (f, maybe) {
		if (!maybe.$) {
			var value = maybe.a;
			return $elm$core$Maybe$Just(
				f(value));
		} else {
			return $elm$core$Maybe$Nothing;
		}
	});
var $author$project$CatalogTable$activeCopyUuid = function (model) {
	return A2($elm$core$Maybe$map, $elm$core$Tuple$first, model.F);
};
var $author$project$Api$annotateTask = F3(
	function (toMsg, id, note) {
		return A3(
			$author$project$Api$postAction,
			toMsg,
			$author$project$Api$taskUrl(id) + '/annotate',
			$elm$json$Json$Encode$object(
				_List_fromArray(
					[
						_Utils_Tuple2(
						'note',
						$elm$json$Json$Encode$string(note))
					])));
	});
var $author$project$CatalogTable$copyUuid = _Platform_outgoingPort('copyUuid', $elm$json$Json$Encode$string);
var $author$project$Api$dropTask = F2(
	function (toMsg, id) {
		return A3(
			$author$project$Api$postAction,
			toMsg,
			$author$project$Api$taskUrl(id) + '/drop',
			$elm$json$Json$Encode$object(_List_Nil));
	});
var $author$project$CatalogTable$Moved = function (a) {
	return {$: 18, a: a};
};
var $author$project$Api$moveTask = F4(
	function (toMsg, id, placement, anchorId) {
		return A3(
			$author$project$Api$postAction,
			toMsg,
			$author$project$Api$taskUrl(id) + '/move',
			$elm$json$Json$Encode$object(
				_List_fromArray(
					[
						_Utils_Tuple2(
						placement,
						$elm$json$Json$Encode$string(anchorId))
					])));
	});
var $author$project$CatalogTable$moveCmd = F2(
	function (uuid, placement) {
		if (!placement.$) {
			var anchor = placement.a;
			return A4($author$project$Api$moveTask, $author$project$CatalogTable$Moved, uuid, 'before', anchor);
		} else {
			var anchor = placement.a;
			return A4($author$project$Api$moveTask, $author$project$CatalogTable$Moved, uuid, 'after', anchor);
		}
	});
var $author$project$CatalogTable$CopyReset = function (a) {
	return {$: 16, a: a};
};
var $elm$core$Process$sleep = _Process_sleep;
var $author$project$CatalogTable$resetCopyAfter = function (uuid) {
	return A2(
		$elm$core$Task$perform,
		function (_v0) {
			return $author$project$CatalogTable$CopyReset(uuid);
		},
		$elm$core$Process$sleep(1300));
};
var $author$project$CatalogTable$RowOpen = F2(
	function (a, b) {
		return {$: 1, a: a, b: b};
	});
var $author$project$CatalogTable$setRowUiValue = F3(
	function (rowUi, uuid, v) {
		if (rowUi.$ === 1) {
			var openId = rowUi.a;
			return _Utils_eq(openId, uuid) ? A2($author$project$CatalogTable$RowOpen, uuid, v) : rowUi;
		} else {
			return $author$project$CatalogTable$NoRowUi;
		}
	});
var $author$project$Api$setWaiting = F3(
	function (toMsg, id, who) {
		return A3(
			$author$project$Api$patchTask,
			toMsg,
			id,
			$elm$json$Json$Encode$object(
				_List_fromArray(
					[
						_Utils_Tuple2(
						'status',
						$elm$json$Json$Encode$string('waiting')),
						_Utils_Tuple2(
						'waitingOn',
						$elm$json$Json$Encode$string(who))
					])));
	});
var $author$project$CatalogTable$rowUiValueFor = F2(
	function (rowUi, uuid) {
		if (rowUi.$ === 1) {
			var openId = rowUi.a;
			var v = rowUi.b;
			return _Utils_eq(openId, uuid) ? $elm$core$Maybe$Just(v) : $elm$core$Maybe$Nothing;
		} else {
			return $elm$core$Maybe$Nothing;
		}
	});
var $author$project$CatalogTable$submitForm = F5(
	function (model, rowUi, uuid, close, toCmd) {
		var _v0 = A2(
			$elm$core$Maybe$map,
			$elm$core$String$trim,
			A2($author$project$CatalogTable$rowUiValueFor, rowUi, uuid));
		if (!_v0.$) {
			var entered = _v0.a;
			return (entered === '') ? _Utils_Tuple3(model, $elm$core$Platform$Cmd$none, $author$project$CatalogTable$None) : _Utils_Tuple3(
				close(
					_Utils_update(
						model,
						{
							C: $elm$core$Maybe$Just(uuid)
						})),
				toCmd(entered),
				$author$project$CatalogTable$None);
		} else {
			return _Utils_Tuple3(model, $elm$core$Platform$Cmd$none, $author$project$CatalogTable$None);
		}
	});
var $author$project$Api$tickTask = F3(
	function (toMsg, id, date) {
		return A3(
			$author$project$Api$postAction,
			toMsg,
			$author$project$Api$taskUrl(id) + '/tickler',
			$elm$json$Json$Encode$object(
				_List_fromArray(
					[
						_Utils_Tuple2(
						'date',
						$elm$json$Json$Encode$string(date))
					])));
	});
var $author$project$CatalogTable$toggleRowUi = F3(
	function (rowUi, uuid, prefill) {
		if (rowUi.$ === 1) {
			var openId = rowUi.a;
			return _Utils_eq(openId, uuid) ? $author$project$CatalogTable$NoRowUi : A2($author$project$CatalogTable$RowOpen, uuid, prefill);
		} else {
			return A2($author$project$CatalogTable$RowOpen, uuid, prefill);
		}
	});
var $author$project$CatalogTable$update = F2(
	function (msg, model) {
		var closedForms = _Utils_update(
			model,
			{l: $author$project$CatalogTable$NoRowUi, u: $elm$core$Maybe$Nothing, q: $author$project$CatalogTable$NoRowUi, r: $author$project$CatalogTable$NoRowUi});
		switch (msg.$) {
			case 0:
				var uuid = msg.a;
				return _Utils_Tuple3(
					_Utils_update(
						closedForms,
						{
							l: A3($author$project$CatalogTable$toggleRowUi, model.l, uuid, '')
						}),
					$elm$core$Platform$Cmd$none,
					$author$project$CatalogTable$None);
			case 1:
				var uuid = msg.a;
				var v = msg.b;
				return _Utils_Tuple3(
					_Utils_update(
						model,
						{
							l: A3($author$project$CatalogTable$setRowUiValue, model.l, uuid, v)
						}),
					$elm$core$Platform$Cmd$none,
					$author$project$CatalogTable$None);
			case 2:
				var uuid = msg.a;
				return A5(
					$author$project$CatalogTable$submitForm,
					model,
					model.l,
					uuid,
					function (m) {
						return _Utils_update(
							m,
							{l: $author$project$CatalogTable$NoRowUi});
					},
					A2($author$project$Api$annotateTask, $author$project$CatalogTable$Wrote, uuid));
			case 3:
				var uuid = msg.a;
				return _Utils_Tuple3(
					_Utils_update(
						closedForms,
						{
							q: A3($author$project$CatalogTable$toggleRowUi, model.q, uuid, '')
						}),
					$elm$core$Platform$Cmd$none,
					$author$project$CatalogTable$None);
			case 4:
				var uuid = msg.a;
				var v = msg.b;
				return _Utils_Tuple3(
					_Utils_update(
						model,
						{
							q: A3($author$project$CatalogTable$setRowUiValue, model.q, uuid, v)
						}),
					$elm$core$Platform$Cmd$none,
					$author$project$CatalogTable$None);
			case 5:
				var uuid = msg.a;
				return A5(
					$author$project$CatalogTable$submitForm,
					model,
					model.q,
					uuid,
					function (m) {
						return _Utils_update(
							m,
							{q: $author$project$CatalogTable$NoRowUi});
					},
					A2($author$project$Api$tickTask, $author$project$CatalogTable$Wrote, uuid));
			case 6:
				var uuid = msg.a;
				var blocker = msg.b;
				return _Utils_Tuple3(
					_Utils_update(
						closedForms,
						{
							r: A3($author$project$CatalogTable$toggleRowUi, model.r, uuid, blocker)
						}),
					$elm$core$Platform$Cmd$none,
					$author$project$CatalogTable$None);
			case 7:
				var uuid = msg.a;
				var v = msg.b;
				return _Utils_Tuple3(
					_Utils_update(
						model,
						{
							r: A3($author$project$CatalogTable$setRowUiValue, model.r, uuid, v)
						}),
					$elm$core$Platform$Cmd$none,
					$author$project$CatalogTable$None);
			case 8:
				var uuid = msg.a;
				return A5(
					$author$project$CatalogTable$submitForm,
					model,
					model.r,
					uuid,
					function (m) {
						return _Utils_update(
							m,
							{r: $author$project$CatalogTable$NoRowUi});
					},
					A2($author$project$Api$setWaiting, $author$project$CatalogTable$Wrote, uuid));
			case 9:
				var uuid = msg.a;
				return _Utils_Tuple3(
					_Utils_update(
						model,
						{
							l: $author$project$CatalogTable$NoRowUi,
							u: _Utils_eq(
								model.u,
								$elm$core$Maybe$Just(uuid)) ? $elm$core$Maybe$Nothing : $elm$core$Maybe$Just(uuid),
							q: $author$project$CatalogTable$NoRowUi,
							r: $author$project$CatalogTable$NoRowUi
						}),
					$elm$core$Platform$Cmd$none,
					$author$project$CatalogTable$None);
			case 10:
				var uuid = msg.a;
				return _Utils_Tuple3(
					_Utils_update(
						model,
						{
							C: $elm$core$Maybe$Just(uuid),
							u: $elm$core$Maybe$Nothing
						}),
					A2($author$project$Api$dropTask, $author$project$CatalogTable$Wrote, uuid),
					$author$project$CatalogTable$None);
			case 11:
				var uuid = msg.a;
				var action = msg.b;
				return _Utils_Tuple3(
					_Utils_update(
						model,
						{
							C: $elm$core$Maybe$Just(uuid),
							u: $elm$core$Maybe$Nothing
						}),
					A2($author$project$CatalogTable$actionCmd, uuid, action),
					$author$project$CatalogTable$None);
			case 12:
				var uuid = msg.a;
				var action = msg.b;
				return _Utils_Tuple3(
					_Utils_update(
						model,
						{u: $elm$core$Maybe$Nothing}),
					$elm$core$Platform$Cmd$none,
					A2($author$project$CatalogTable$Extra, action, uuid));
			case 13:
				if (!msg.a.$) {
					return _Utils_Tuple3(model, $elm$core$Platform$Cmd$none, $author$project$CatalogTable$Reload);
				} else {
					var err = msg.a.a;
					return _Utils_Tuple3(
						_Utils_update(
							model,
							{
								af: $elm$core$Maybe$Just(
									$author$project$Ui$warn(
										$author$project$Api$httpErrorLabel(err))),
								C: $elm$core$Maybe$Nothing
							}),
						$elm$core$Platform$Cmd$none,
						$author$project$CatalogTable$None);
				}
			case 14:
				var uuid = msg.a;
				return _Utils_Tuple3(
					_Utils_update(
						model,
						{
							F: $elm$core$Maybe$Just(
								_Utils_Tuple2(uuid, 0))
						}),
					$author$project$CatalogTable$copyUuid(uuid),
					$author$project$CatalogTable$None);
			case 15:
				var uuid = msg.a;
				return _Utils_eq(
					$author$project$CatalogTable$activeCopyUuid(model),
					$elm$core$Maybe$Just(uuid)) ? _Utils_Tuple3(
					_Utils_update(
						model,
						{
							F: $elm$core$Maybe$Just(
								_Utils_Tuple2(uuid, 1))
						}),
					$author$project$CatalogTable$resetCopyAfter(uuid),
					$author$project$CatalogTable$None) : _Utils_Tuple3(model, $elm$core$Platform$Cmd$none, $author$project$CatalogTable$None);
			case 16:
				var uuid = msg.a;
				return _Utils_eq(
					$author$project$CatalogTable$activeCopyUuid(model),
					$elm$core$Maybe$Just(uuid)) ? _Utils_Tuple3(
					_Utils_update(
						model,
						{F: $elm$core$Maybe$Nothing}),
					$elm$core$Platform$Cmd$none,
					$author$project$CatalogTable$None) : _Utils_Tuple3(model, $elm$core$Platform$Cmd$none, $author$project$CatalogTable$None);
			case 17:
				var uuid = msg.a;
				var placement = msg.b;
				return _Utils_Tuple3(
					_Utils_update(
						model,
						{u: $elm$core$Maybe$Nothing}),
					A2($author$project$CatalogTable$moveCmd, uuid, placement),
					A2($author$project$CatalogTable$Reordered, uuid, placement));
			default:
				if (!msg.a.$) {
					return _Utils_Tuple3(model, $elm$core$Platform$Cmd$none, $author$project$CatalogTable$Reload);
				} else {
					var err = msg.a.a;
					return _Utils_Tuple3(
						_Utils_update(
							model,
							{
								af: $elm$core$Maybe$Just(
									$author$project$Ui$warn(
										$author$project$Api$httpErrorLabel(err)))
							}),
						$elm$core$Platform$Cmd$none,
						$author$project$CatalogTable$Reload);
				}
		}
	});
var $author$project$Dashboard$updateLoaded = F2(
	function (msg, state) {
		switch (msg.$) {
			case 2:
				var s = msg.a;
				return _Utils_Tuple2(
					$author$project$Dashboard$Loaded(
						A2(
							$author$project$Dashboard$mapView,
							function (v) {
								return _Utils_update(
									v,
									{f: s});
							},
							state)),
					$elm$core$Platform$Cmd$none);
			case 3:
				var project = msg.a;
				return _Utils_Tuple2(
					$author$project$Dashboard$Loaded(
						A2(
							$author$project$Dashboard$mapScope,
							$author$project$ProjectScope$toggleOnly(project),
							state)),
					$elm$core$Platform$Cmd$none);
			case 4:
				var project = msg.a;
				return _Utils_Tuple2(
					$author$project$Dashboard$Loaded(
						A2(
							$author$project$Dashboard$mapScope,
							$author$project$ProjectScope$toggleHidden(project),
							state)),
					$elm$core$Platform$Cmd$none);
			case 5:
				return _Utils_Tuple2(
					$author$project$Dashboard$Loaded(
						A2(
							$author$project$Dashboard$mapScope,
							$elm$core$Basics$always($author$project$ProjectScope$empty),
							state)),
					$elm$core$Platform$Cmd$none);
			case 6:
				var open = msg.a;
				return _Utils_Tuple2(
					$author$project$Dashboard$Loaded(
						A2(
							$author$project$Dashboard$mapView,
							function (v) {
								return _Utils_update(
									v,
									{Y: open});
							},
							state)),
					$elm$core$Platform$Cmd$none);
			case 7:
				var raw = msg.a;
				return _Utils_Tuple2(
					$author$project$Dashboard$Loaded(
						A2(
							$author$project$Dashboard$mapFilters,
							function (f) {
								return _Utils_update(
									f,
									{
										bu: $author$project$Dashboard$nonEmpty(raw)
									});
							},
							state)),
					$elm$core$Platform$Cmd$none);
			case 8:
				var raw = msg.a;
				return _Utils_Tuple2(
					$author$project$Dashboard$Loaded(
						A2(
							$author$project$Dashboard$mapFilters,
							function (f) {
								return _Utils_update(
									f,
									{Z: raw});
							},
							state)),
					$elm$core$Platform$Cmd$none);
			case 9:
				var raw = msg.a;
				return _Utils_Tuple2(
					$author$project$Dashboard$Loaded(
						A2(
							$author$project$Dashboard$mapFilters,
							function (f) {
								return _Utils_update(
									f,
									{au: raw});
							},
							state)),
					$elm$core$Platform$Cmd$none);
			case 10:
				return _Utils_Tuple2(
					$author$project$Dashboard$Loaded(
						$author$project$Dashboard$resetFilters(state)),
					$elm$core$Platform$Cmd$none);
			case 11:
				var size = msg.a;
				return _Utils_Tuple2(
					$author$project$Dashboard$Loaded(
						A2(
							$author$project$Dashboard$mapView,
							function (v) {
								return _Utils_update(
									v,
									{al: size, A: $elm$core$Dict$empty});
							},
							state)),
					$author$project$Dashboard$savePageSize(
						$author$project$CatalogTable$pageSizeKey(size)));
			case 12:
				var page = msg.a;
				return _Utils_Tuple2(
					$author$project$Dashboard$Loaded(
						A2(
							$author$project$Dashboard$mapView,
							function (v) {
								return _Utils_update(
									v,
									{
										A: A3($elm$core$Dict$insert, v.f, page, v.A)
									});
							},
							state)),
					$elm$core$Platform$Cmd$none);
			case 13:
				var sub = msg.a;
				var _v1 = A2($author$project$CatalogTable$update, sub, state.p);
				var tableModel = _v1.a;
				var cmd = _v1.b;
				var out = _v1.c;
				var next = _Utils_update(
					state,
					{p: tableModel});
				switch (out.$) {
					case 1:
						return _Utils_Tuple2(
							$author$project$Dashboard$Loaded(next),
							$elm$core$Platform$Cmd$batch(
								_List_fromArray(
									[
										A2($elm$core$Platform$Cmd$map, $author$project$Dashboard$TableMsg, cmd),
										$author$project$Dashboard$reload
									])));
					case 3:
						var uuid = out.a;
						var placement = out.b;
						return _Utils_Tuple2(
							$author$project$Dashboard$Loaded(
								A3($author$project$Dashboard$showMove, uuid, placement, next)),
							A2($elm$core$Platform$Cmd$map, $author$project$Dashboard$TableMsg, cmd));
					default:
						return _Utils_Tuple2(
							$author$project$Dashboard$Loaded(next),
							A2($elm$core$Platform$Cmd$map, $author$project$Dashboard$TableMsg, cmd));
				}
			case 0:
				return _Utils_Tuple2(
					$author$project$Dashboard$Loaded(state),
					$elm$core$Platform$Cmd$none);
			default:
				return _Utils_Tuple2(
					$author$project$Dashboard$Loaded(state),
					$elm$core$Platform$Cmd$none);
		}
	});
var $author$project$Dashboard$update = F2(
	function (msg, model) {
		var _v0 = _Utils_Tuple2(msg, model);
		_v0$5:
		while (true) {
			switch (_v0.b.$) {
				case 0:
					if (!_v0.a.$) {
						if (!_v0.a.a.$) {
							var payload = _v0.a.a.a;
							var pageSize = _v0.b.a;
							return _Utils_Tuple2(
								$author$project$Dashboard$Loaded(
									A2($author$project$Dashboard$freshState, pageSize, payload)),
								$elm$core$Platform$Cmd$none);
						} else {
							var err = _v0.a.a.a;
							return _Utils_Tuple2(
								$author$project$Dashboard$Failed(
									$author$project$Api$httpErrorLabel(err)),
								$elm$core$Platform$Cmd$none);
						}
					} else {
						break _v0$5;
					}
				case 2:
					if (_v0.a.$ === 1) {
						if (!_v0.a.a.$) {
							var payload = _v0.a.a.a;
							var state = _v0.b.a;
							return _Utils_Tuple2(
								$author$project$Dashboard$Loaded(
									_Utils_update(
										state,
										{
											N: payload.N,
											G: payload.G,
											J: payload.J,
											k: payload.k,
											p: $author$project$CatalogTable$settle(state.p)
										})),
								$elm$core$Platform$Cmd$none);
						} else {
							var err = _v0.a.a.a;
							var state = _v0.b.a;
							return _Utils_Tuple2(
								$author$project$Dashboard$Loaded(
									A2(
										$author$project$Dashboard$tableBanner,
										state,
										$author$project$Api$httpErrorLabel(err))),
								$elm$core$Platform$Cmd$none);
						}
					} else {
						var state = _v0.b.a;
						return A2($author$project$Dashboard$updateLoaded, msg, state);
					}
				default:
					break _v0$5;
			}
		}
		return _Utils_Tuple2(model, $elm$core$Platform$Cmd$none);
	});
var $elm$json$Json$Decode$value = _Json_decodeValue;
var $elm$html$Html$Attributes$stringProperty = F2(
	function (key, string) {
		return A2(
			_VirtualDom_property,
			key,
			$elm$json$Json$Encode$string(string));
	});
var $elm$html$Html$Attributes$class = $elm$html$Html$Attributes$stringProperty('className');
var $elm$html$Html$div = _VirtualDom_node('div');
var $elm$virtual_dom$VirtualDom$text = _VirtualDom_text;
var $elm$html$Html$text = $elm$virtual_dom$VirtualDom$text;
var $author$project$Ui$bannerView = function (banner) {
	return A2(
		$elm$html$Html$div,
		_List_fromArray(
			[
				$elm$html$Html$Attributes$class('banner ' + banner.am)
			]),
		_List_fromArray(
			[
				$elm$html$Html$text(banner.aj)
			]));
};
var $elm$json$Json$Encode$bool = _Json_wrap;
var $elm$html$Html$Attributes$boolProperty = F2(
	function (key, bool) {
		return A2(
			_VirtualDom_property,
			key,
			$elm$json$Json$Encode$bool(bool));
	});
var $elm$html$Html$Attributes$hidden = $elm$html$Html$Attributes$boolProperty('hidden');
var $author$project$Ui$hiddenBannerView = A2(
	$elm$html$Html$div,
	_List_fromArray(
		[
			$elm$html$Html$Attributes$class('banner'),
			$elm$html$Html$Attributes$hidden(true)
		]),
	_List_Nil);
var $elm$html$Html$h2 = _VirtualDom_node('h2');
var $elm$virtual_dom$VirtualDom$keyedNode = function (tag) {
	return _VirtualDom_keyedNode(
		_VirtualDom_noScript(tag));
};
var $elm$html$Html$Keyed$node = $elm$virtual_dom$VirtualDom$keyedNode;
var $author$project$Catalog$keyedRows = F2(
	function (render, tasks) {
		return A3(
			$elm$html$Html$Keyed$node,
			'tbody',
			_List_Nil,
			A2(
				$elm$core$List$map,
				function (t) {
					return _Utils_Tuple2(
						t.ac,
						render(t));
				},
				tasks));
	});
var $elm$virtual_dom$VirtualDom$map = _VirtualDom_map;
var $elm$html$Html$map = $elm$virtual_dom$VirtualDom$map;
var $author$project$CatalogTable$CopyUuid = function (a) {
	return {$: 14, a: a};
};
var $author$project$CatalogTable$RunAction = F2(
	function (a, b) {
		return {$: 11, a: a, b: b};
	});
var $author$project$CatalogTable$ToggleMenu = function (a) {
	return {$: 9, a: a};
};
var $author$project$CatalogTable$SetAnnotValue = F2(
	function (a, b) {
		return {$: 1, a: a, b: b};
	});
var $author$project$CatalogTable$SubmitAnnot = function (a) {
	return {$: 2, a: a};
};
var $elm$html$Html$Attributes$autocomplete = function (bool) {
	return A2(
		$elm$html$Html$Attributes$stringProperty,
		'autocomplete',
		bool ? 'on' : 'off');
};
var $elm$html$Html$form = _VirtualDom_node('form');
var $elm$html$Html$input = _VirtualDom_node('input');
var $elm$html$Html$Events$alwaysStop = function (x) {
	return _Utils_Tuple2(x, true);
};
var $elm$virtual_dom$VirtualDom$MayStopPropagation = function (a) {
	return {$: 1, a: a};
};
var $elm$virtual_dom$VirtualDom$on = _VirtualDom_on;
var $elm$html$Html$Events$stopPropagationOn = F2(
	function (event, decoder) {
		return A2(
			$elm$virtual_dom$VirtualDom$on,
			event,
			$elm$virtual_dom$VirtualDom$MayStopPropagation(decoder));
	});
var $elm$json$Json$Decode$at = F2(
	function (fields, decoder) {
		return A3($elm$core$List$foldr, $elm$json$Json$Decode$field, decoder, fields);
	});
var $elm$html$Html$Events$targetValue = A2(
	$elm$json$Json$Decode$at,
	_List_fromArray(
		['target', 'value']),
	$elm$json$Json$Decode$string);
var $elm$html$Html$Events$onInput = function (tagger) {
	return A2(
		$elm$html$Html$Events$stopPropagationOn,
		'input',
		A2(
			$elm$json$Json$Decode$map,
			$elm$html$Html$Events$alwaysStop,
			A2($elm$json$Json$Decode$map, tagger, $elm$html$Html$Events$targetValue)));
};
var $elm$html$Html$Events$alwaysPreventDefault = function (msg) {
	return _Utils_Tuple2(msg, true);
};
var $elm$virtual_dom$VirtualDom$MayPreventDefault = function (a) {
	return {$: 2, a: a};
};
var $elm$html$Html$Events$preventDefaultOn = F2(
	function (event, decoder) {
		return A2(
			$elm$virtual_dom$VirtualDom$on,
			event,
			$elm$virtual_dom$VirtualDom$MayPreventDefault(decoder));
	});
var $elm$html$Html$Events$onSubmit = function (msg) {
	return A2(
		$elm$html$Html$Events$preventDefaultOn,
		'submit',
		A2(
			$elm$json$Json$Decode$map,
			$elm$html$Html$Events$alwaysPreventDefault,
			$elm$json$Json$Decode$succeed(msg)));
};
var $elm$html$Html$Attributes$placeholder = $elm$html$Html$Attributes$stringProperty('placeholder');
var $elm$html$Html$Attributes$value = $elm$html$Html$Attributes$stringProperty('value');
var $author$project$CatalogTable$annotForm = F3(
	function (busy, annotUi, t) {
		return A2(
			$elm$html$Html$form,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('annot-form'),
					$elm$html$Html$Attributes$hidden(
					_Utils_eq(
						A2($author$project$CatalogTable$rowUiValueFor, annotUi, t.ac),
						$elm$core$Maybe$Nothing)),
					$elm$html$Html$Events$onSubmit(
					$author$project$CatalogTable$SubmitAnnot(t.ac))
				]),
			_List_fromArray(
				[
					A2(
					$elm$html$Html$input,
					_List_fromArray(
						[
							$elm$html$Html$Attributes$class('input annot-input'),
							$elm$html$Html$Attributes$placeholder('add a note…'),
							$elm$html$Html$Attributes$autocomplete(false),
							$elm$html$Html$Attributes$value(
							A2(
								$elm$core$Maybe$withDefault,
								'',
								A2($author$project$CatalogTable$rowUiValueFor, annotUi, t.ac))),
							$elm$html$Html$Events$onInput(
							$author$project$CatalogTable$SetAnnotValue(t.ac))
						]),
					_List_Nil)
				]));
	});
var $elm$virtual_dom$VirtualDom$attribute = F2(
	function (key, value) {
		return A2(
			_VirtualDom_attribute,
			_VirtualDom_noOnOrFormAction(key),
			_VirtualDom_noJavaScriptOrHtmlUri(value));
	});
var $elm$html$Html$Attributes$attribute = $elm$virtual_dom$VirtualDom$attribute;
var $elm$html$Html$button = _VirtualDom_node('button');
var $elm$html$Html$Attributes$disabled = $elm$html$Html$Attributes$boolProperty('disabled');
var $author$project$Ui$iconBody = function (name) {
	switch (name) {
		case 'dots':
			return '<circle cx=\u002212\u0022 cy=\u00225\u0022 r=\u00221.7\u0022 fill=\u0022currentColor\u0022 stroke=\u0022none\u0022/><circle cx=\u002212\u0022 cy=\u002212\u0022 r=\u00221.7\u0022 fill=\u0022currentColor\u0022 stroke=\u0022none\u0022/><circle cx=\u002212\u0022 cy=\u002219\u0022 r=\u00221.7\u0022 fill=\u0022currentColor\u0022 stroke=\u0022none\u0022/>';
		case 'copy':
			return '<rect x=\u00229\u0022 y=\u00229\u0022 width=\u002212\u0022 height=\u002212\u0022 rx=\u00222\u0022/><path d=\u0022M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1\u0022/>';
		case 'check':
			return '<path d=\u0022M20 6 9 17l-5-5\u0022/>';
		case 'moon':
			return '<path d=\u0022M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z\u0022/>';
		case 'clock':
			return '<circle cx=\u002212\u0022 cy=\u002212\u0022 r=\u00229\u0022/><path d=\u0022M12 7.5V12l3 1.8\u0022/>';
		case 'edit':
			return '<path d=\u0022M12 20h9\u0022/><path d=\u0022M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z\u0022/>';
		case 'square':
			return '<rect x=\u00226\u0022 y=\u00226\u0022 width=\u002212\u0022 height=\u002212\u0022 rx=\u00221.5\u0022/>';
		case 'chevron-up':
			return '<path d=\u0022M6 15l6-6 6 6\u0022/>';
		case 'chevron-down':
			return '<path d=\u0022M6 9l6 6 6-6\u0022/>';
		case 'chevron-right':
			return '<path d=\u0022M9 6l6 6-6 6\u0022/>';
		case 'archive':
			return '<rect x=\u00223\u0022 y=\u00224\u0022 width=\u002218\u0022 height=\u00224\u0022 rx=\u00221\u0022/><path d=\u0022M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8\u0022/><path d=\u0022M10 12h4\u0022/>';
		case 'columns':
			return '<rect x=\u00223\u0022 y=\u00224\u0022 width=\u002218\u0022 height=\u002216\u0022 rx=\u00221.5\u0022/><path d=\u0022M9 4v16\u0022/><path d=\u0022M15 4v16\u0022/>';
		case 'arrow-right':
			return '<path d=\u0022M5 12h14\u0022/><path d=\u0022M13 6l6 6-6 6\u0022/>';
		case 'arrow-left':
			return '<path d=\u0022M19 12H5\u0022/><path d=\u0022M11 6l-6 6 6 6\u0022/>';
		case 'user':
			return '<path d=\u0022M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2\u0022/><circle cx=\u002212\u0022 cy=\u00227\u0022 r=\u00224\u0022/>';
		case 'trash':
			return '<path d=\u0022M4 7h16\u0022/><path d=\u0022M10 4h4a1 1 0 0 1 1 1v2H9V5a1 1 0 0 1 1-1z\u0022/><path d=\u0022M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13\u0022/>';
		default:
			return '';
	}
};
var $author$project$Ui$iconSvg = function (name) {
	return '<svg xmlns=\u0022http://www.w3.org/2000/svg\u0022 viewBox=\u00220 0 24 24\u0022 width=\u00221em\u0022 height=\u00221em\u0022 fill=\u0022none\u0022 stroke=\u0022currentColor\u0022 stroke-width=\u00222\u0022 stroke-linecap=\u0022round\u0022 stroke-linejoin=\u0022round\u0022 focusable=\u0022false\u0022>' + ($author$project$Ui$iconBody(name) + '</svg>');
};
var $elm$virtual_dom$VirtualDom$node = function (tag) {
	return _VirtualDom_node(
		_VirtualDom_noScript(tag));
};
var $elm$html$Html$node = $elm$virtual_dom$VirtualDom$node;
var $author$project$Ui$icon = function (name) {
	return A3(
		$elm$html$Html$node,
		'inner-html',
		_List_fromArray(
			[
				$elm$html$Html$Attributes$class('icon'),
				A2($elm$html$Html$Attributes$attribute, 'aria-hidden', 'true'),
				A2(
				$elm$html$Html$Attributes$attribute,
				'content',
				$author$project$Ui$iconSvg(name))
			]),
		_List_Nil);
};
var $author$project$CatalogTable$DropTask = function (a) {
	return {$: 10, a: a};
};
var $author$project$CatalogTable$RunExtra = F2(
	function (a, b) {
		return {$: 12, a: a, b: b};
	});
var $author$project$CatalogTable$ToggleAnnot = function (a) {
	return {$: 0, a: a};
};
var $author$project$CatalogTable$ToggleTick = function (a) {
	return {$: 3, a: a};
};
var $author$project$CatalogTable$ToggleWaiting = F2(
	function (a, b) {
		return {$: 6, a: a, b: b};
	});
var $author$project$CatalogTable$isWaiting = function (t) {
	return A2($elm$core$List$member, 'waiting', t.cj);
};
var $elm$virtual_dom$VirtualDom$Normal = function (a) {
	return {$: 0, a: a};
};
var $elm$html$Html$Events$on = F2(
	function (event, decoder) {
		return A2(
			$elm$virtual_dom$VirtualDom$on,
			event,
			$elm$virtual_dom$VirtualDom$Normal(decoder));
	});
var $elm$html$Html$Events$onClick = function (msg) {
	return A2(
		$elm$html$Html$Events$on,
		'click',
		$elm$json$Json$Decode$succeed(msg));
};
var $elm$html$Html$span = _VirtualDom_node('span');
var $elm$html$Html$Attributes$type_ = $elm$html$Html$Attributes$stringProperty('type');
var $author$project$CatalogTable$menuBtn = F5(
	function (busy, iconName, extraClass, label, msg) {
		return A2(
			$elm$html$Html$button,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class(
					'menu-item' + ((extraClass === '') ? '' : (' ' + extraClass))),
					$elm$html$Html$Attributes$type_('button'),
					$elm$html$Html$Attributes$disabled(busy),
					$elm$html$Html$Events$onClick(msg)
				]),
			_List_fromArray(
				[
					$author$project$Ui$icon(iconName),
					A2(
					$elm$html$Html$span,
					_List_fromArray(
						[
							$elm$html$Html$Attributes$class('menu-item-label')
						]),
					_List_fromArray(
						[
							$elm$html$Html$text(label)
						]))
				]));
	});
var $author$project$CatalogTable$menuItems = F3(
	function (config, busy, t) {
		var opts = config.bi;
		return $elm$core$List$concat(
			_List_fromArray(
				[
					opts.ay ? _List_fromArray(
					[
						A5(
						$author$project$CatalogTable$menuBtn,
						busy,
						'arrow-right',
						'',
						'Next',
						A2($author$project$CatalogTable$RunAction, t.ac, 'next'))
					]) : _List_Nil,
					t.b$ ? _List_fromArray(
					[
						A5(
						$author$project$CatalogTable$menuBtn,
						busy,
						'square',
						'',
						'Stop',
						A2($author$project$CatalogTable$RunAction, t.ac, 'stop'))
					]) : _List_Nil,
					(t.b$ || opts.ap) ? _List_Nil : _List_fromArray(
					[
						A5(
						$author$project$CatalogTable$menuBtn,
						busy,
						'moon',
						'',
						'Someday',
						A2($author$project$CatalogTable$RunAction, t.ac, 'someday'))
					]),
					t.b$ ? _List_Nil : _List_fromArray(
					[
						A5(
						$author$project$CatalogTable$menuBtn,
						busy,
						'user',
						'waiting-toggle',
						$author$project$CatalogTable$isWaiting(t) ? 'Blocker…' : 'Waiting…',
						A2(
							$author$project$CatalogTable$ToggleWaiting,
							t.ac,
							A2($elm$core$Maybe$withDefault, '', t.cr))),
						A5(
						$author$project$CatalogTable$menuBtn,
						busy,
						'clock',
						'tick-toggle',
						'Tickler…',
						$author$project$CatalogTable$ToggleTick(t.ac))
					]),
					_List_fromArray(
					[
						A5(
						$author$project$CatalogTable$menuBtn,
						busy,
						'edit',
						'annot-toggle',
						'Note…',
						$author$project$CatalogTable$ToggleAnnot(t.ac))
					]),
					A2(
					$elm$core$List$map,
					function (i) {
						return A5(
							$author$project$CatalogTable$menuBtn,
							busy,
							i.aU,
							i.an,
							i.a_,
							A2($author$project$CatalogTable$RunExtra, t.ac, i.aD));
					},
					config.aN(t)),
					t.b$ ? _List_Nil : _List_fromArray(
					[
						A5(
						$author$project$CatalogTable$menuBtn,
						busy,
						'check',
						'',
						'Done',
						A2($author$project$CatalogTable$RunAction, t.ac, 'done'))
					]),
					_List_fromArray(
					[
						A5(
						$author$project$CatalogTable$menuBtn,
						busy,
						'trash',
						'danger',
						'Drop',
						$author$project$CatalogTable$DropTask(t.ac))
					])
				]));
	});
var $elm$html$Html$td = _VirtualDom_node('td');
var $author$project$CatalogTable$SetTickValue = F2(
	function (a, b) {
		return {$: 4, a: a, b: b};
	});
var $author$project$CatalogTable$SubmitTick = function (a) {
	return {$: 5, a: a};
};
var $elm$html$Html$Attributes$required = $elm$html$Html$Attributes$boolProperty('required');
var $author$project$CatalogTable$tickForm = F3(
	function (busy, tickUi, t) {
		return A2(
			$elm$html$Html$form,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('tick-form'),
					$elm$html$Html$Attributes$hidden(
					_Utils_eq(
						A2($author$project$CatalogTable$rowUiValueFor, tickUi, t.ac),
						$elm$core$Maybe$Nothing)),
					$elm$html$Html$Events$onSubmit(
					$author$project$CatalogTable$SubmitTick(t.ac))
				]),
			_List_fromArray(
				[
					A2(
					$elm$html$Html$input,
					_List_fromArray(
						[
							$elm$html$Html$Attributes$class('input tick-input'),
							$elm$html$Html$Attributes$type_('date'),
							$elm$html$Html$Attributes$required(true),
							$elm$html$Html$Attributes$value(
							A2(
								$elm$core$Maybe$withDefault,
								'',
								A2($author$project$CatalogTable$rowUiValueFor, tickUi, t.ac))),
							$elm$html$Html$Events$onInput(
							$author$project$CatalogTable$SetTickValue(t.ac))
						]),
					_List_Nil),
					A2(
					$elm$html$Html$button,
					_List_fromArray(
						[
							$elm$html$Html$Attributes$class('btn ghost tick-set'),
							$elm$html$Html$Attributes$type_('submit'),
							$elm$html$Html$Attributes$disabled(busy)
						]),
					_List_fromArray(
						[
							$elm$html$Html$text('set')
						]))
				]));
	});
var $author$project$CatalogTable$SetWaitingValue = F2(
	function (a, b) {
		return {$: 7, a: a, b: b};
	});
var $author$project$CatalogTable$SubmitWaiting = function (a) {
	return {$: 8, a: a};
};
var $author$project$CatalogTable$waitingForm = F3(
	function (busy, waitingUi, t) {
		return A2(
			$elm$html$Html$form,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('waiting-form'),
					$elm$html$Html$Attributes$hidden(
					_Utils_eq(
						A2($author$project$CatalogTable$rowUiValueFor, waitingUi, t.ac),
						$elm$core$Maybe$Nothing)),
					$elm$html$Html$Events$onSubmit(
					$author$project$CatalogTable$SubmitWaiting(t.ac))
				]),
			_List_fromArray(
				[
					A2(
					$elm$html$Html$input,
					_List_fromArray(
						[
							$elm$html$Html$Attributes$class('input waiting-input'),
							$elm$html$Html$Attributes$placeholder('Waiting on whom?'),
							$elm$html$Html$Attributes$autocomplete(false),
							$elm$html$Html$Attributes$required(true),
							$elm$html$Html$Attributes$value(
							A2(
								$elm$core$Maybe$withDefault,
								'',
								A2($author$project$CatalogTable$rowUiValueFor, waitingUi, t.ac))),
							$elm$html$Html$Events$onInput(
							$author$project$CatalogTable$SetWaitingValue(t.ac))
						]),
					_List_Nil),
					A2(
					$elm$html$Html$button,
					_List_fromArray(
						[
							$elm$html$Html$Attributes$class('btn ghost waiting-set'),
							$elm$html$Html$Attributes$type_('submit'),
							$elm$html$Html$Attributes$disabled(busy)
						]),
					_List_fromArray(
						[
							$elm$html$Html$text('Set')
						]))
				]));
	});
var $author$project$CatalogTable$actionCells = F3(
	function (config, model, t) {
		var busy = _Utils_eq(
			model.C,
			$elm$core$Maybe$Just(t.ac));
		return _List_fromArray(
			[
				A2(
				$elm$html$Html$td,
				_List_fromArray(
					[
						$elm$html$Html$Attributes$class('c-default')
					]),
				_List_fromArray(
					[
						t.b$ ? A2(
						$elm$html$Html$button,
						_List_fromArray(
							[
								$elm$html$Html$Attributes$class('btn'),
								$elm$html$Html$Attributes$type_('button'),
								$elm$html$Html$Attributes$disabled(busy),
								$elm$html$Html$Events$onClick(
								A2($author$project$CatalogTable$RunAction, t.ac, 'done'))
							]),
						_List_fromArray(
							[
								$elm$html$Html$text('done')
							])) : A2(
						$elm$html$Html$button,
						_List_fromArray(
							[
								$elm$html$Html$Attributes$class('btn'),
								$elm$html$Html$Attributes$type_('button'),
								$elm$html$Html$Attributes$disabled(busy),
								$elm$html$Html$Events$onClick(
								A2($author$project$CatalogTable$RunAction, t.ac, 'start'))
							]),
						_List_fromArray(
							[
								$elm$html$Html$text('start')
							]))
					])),
				A2(
				$elm$html$Html$td,
				_List_fromArray(
					[
						$elm$html$Html$Attributes$class('c-actions')
					]),
				_List_fromArray(
					[
						A2(
						$elm$html$Html$div,
						_List_fromArray(
							[
								$elm$html$Html$Attributes$class('row-menu')
							]),
						_List_fromArray(
							[
								A2(
								$elm$html$Html$button,
								_List_fromArray(
									[
										$elm$html$Html$Attributes$class('btn ghost menu-toggle'),
										$elm$html$Html$Attributes$type_('button'),
										A2($elm$html$Html$Attributes$attribute, 'aria-label', 'actions'),
										$elm$html$Html$Attributes$disabled(busy),
										$elm$html$Html$Events$onClick(
										$author$project$CatalogTable$ToggleMenu(t.ac))
									]),
								_List_fromArray(
									[
										$author$project$Ui$icon('dots')
									])),
								_Utils_eq(
								model.u,
								$elm$core$Maybe$Just(t.ac)) ? A2(
								$elm$html$Html$div,
								_List_fromArray(
									[
										$elm$html$Html$Attributes$class('menu-pop')
									]),
								A3($author$project$CatalogTable$menuItems, config, busy, t)) : $elm$html$Html$text('')
							])),
						A3($author$project$CatalogTable$tickForm, busy, model.q, t),
						A3($author$project$CatalogTable$annotForm, busy, model.l, t),
						A3($author$project$CatalogTable$waitingForm, busy, model.r, t)
					]))
			]);
	});
var $author$project$Catalog$annotationsLabel = function (n) {
	return _Utils_ap(
		$elm$core$String$fromInt(n),
		(n === 1) ? ' annotation' : ' annotations');
};
var $elm$core$List$isEmpty = function (xs) {
	if (!xs.b) {
		return true;
	} else {
		return false;
	}
};
var $author$project$Catalog$rawHtml = function (html) {
	return A3(
		$elm$html$Html$node,
		'inner-html',
		_List_fromArray(
			[
				A2($elm$html$Html$Attributes$attribute, 'content', html)
			]),
		_List_Nil);
};
var $author$project$Catalog$annotationsView = function (annotations) {
	return $elm$core$List$isEmpty(annotations) ? $elm$html$Html$text('') : A3(
		$elm$html$Html$node,
		'details',
		_List_fromArray(
			[
				$elm$html$Html$Attributes$class('annots-card')
			]),
		_List_fromArray(
			[
				A3(
				$elm$html$Html$node,
				'summary',
				_List_fromArray(
					[
						$elm$html$Html$Attributes$class('annots-summary')
					]),
				_List_fromArray(
					[
						$elm$html$Html$text(
						$author$project$Catalog$annotationsLabel(
							$elm$core$List$length(annotations)))
					])),
				A2(
				$elm$html$Html$div,
				_List_fromArray(
					[
						$elm$html$Html$Attributes$class('annots')
					]),
				A2(
					$elm$core$List$map,
					function (a) {
						return A2(
							$elm$html$Html$div,
							_List_fromArray(
								[
									$elm$html$Html$Attributes$class('body-note')
								]),
							_List_fromArray(
								[
									$author$project$Catalog$rawHtml(a)
								]));
					},
					annotations))
			]));
};
var $author$project$CatalogTable$blockerLine = function (t) {
	var _v0 = _Utils_Tuple2(
		$author$project$CatalogTable$isWaiting(t),
		t.cr);
	if (_v0.a && (!_v0.b.$)) {
		var who = _v0.b.a;
		return A2(
			$elm$html$Html$div,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('blocker-line text-caption text-fg-2')
				]),
			_List_fromArray(
				[
					$elm$html$Html$text('Waiting on: ' + who)
				]));
	} else {
		return $elm$html$Html$text('');
	}
};
var $author$project$Catalog$copyIdButton = F3(
	function (toMsg, copyStage, t) {
		var _v0 = function () {
			if (!copyStage.$) {
				if (!copyStage.a) {
					var _v2 = copyStage.a;
					return _Utils_Tuple2(
						' is-copying',
						_List_fromArray(
							[
								A2(
								$elm$html$Html$span,
								_List_fromArray(
									[
										$elm$html$Html$Attributes$class('copy-spinner'),
										A2($elm$html$Html$Attributes$attribute, 'aria-hidden', 'true')
									]),
								_List_Nil)
							]));
				} else {
					var _v3 = copyStage.a;
					return _Utils_Tuple2(
						' is-copied',
						_List_fromArray(
							[
								$author$project$Ui$icon('check'),
								A2(
								$elm$html$Html$span,
								_List_fromArray(
									[
										$elm$html$Html$Attributes$class('copy-id-label')
									]),
								_List_fromArray(
									[
										$elm$html$Html$text('copied')
									]))
							]));
				}
			} else {
				return _Utils_Tuple2(
					'',
					_List_fromArray(
						[
							$author$project$Ui$icon('copy'),
							A2(
							$elm$html$Html$span,
							_List_fromArray(
								[
									$elm$html$Html$Attributes$class('copy-id-label')
								]),
							_List_fromArray(
								[
									$elm$html$Html$text(t.br)
								]))
						]));
			}
		}();
		var extraClass = _v0.a;
		var body = _v0.b;
		return A2(
			$elm$html$Html$button,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('btn ghost copy-id' + extraClass),
					$elm$html$Html$Attributes$type_('button'),
					A2($elm$html$Html$Attributes$attribute, 'title', 'copy id'),
					A2($elm$html$Html$Attributes$attribute, 'aria-label', 'copy id'),
					$elm$html$Html$Events$onClick(
					toMsg(t.ac))
				]),
			body);
	});
var $elm$html$Html$li = _VirtualDom_node('li');
var $elm$html$Html$ol = _VirtualDom_node('ol');
var $author$project$Catalog$takeWhile = F2(
	function (keep, list) {
		if (list.b) {
			var x = list.a;
			var rest = list.b;
			return keep(x) ? A2(
				$elm$core$List$cons,
				x,
				A2($author$project$Catalog$takeWhile, keep, rest)) : _List_Nil;
		} else {
			return _List_Nil;
		}
	});
var $author$project$Catalog$flowCrumb = function (t) {
	var _v0 = t.aP;
	if (_v0.$ === 1) {
		return $elm$html$Html$text('');
	} else {
		var current = _v0.a;
		var passed = A2($elm$core$List$member, current, t.ah) ? A2(
			$author$project$Catalog$takeWhile,
			$elm$core$Basics$neq(current),
			t.ah) : _List_Nil;
		var step = function (stage) {
			return A2(
				$elm$html$Html$li,
				A2(
					$elm$core$List$cons,
					$elm$html$Html$Attributes$class(
						'flow-crumb-step' + (_Utils_eq(stage, current) ? ' is-current' : (A2($elm$core$List$member, stage, passed) ? ' is-passed' : ''))),
					_Utils_eq(stage, current) ? _List_fromArray(
						[
							A2($elm$html$Html$Attributes$attribute, 'aria-current', 'step')
						]) : _List_Nil),
				_List_fromArray(
					[
						$elm$html$Html$text(stage)
					]));
		};
		return A2(
			$elm$html$Html$ol,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('flow-crumb'),
					A2($elm$html$Html$Attributes$attribute, 'aria-label', 'flow stage')
				]),
			A2($elm$core$List$map, step, t.ah));
	}
};
var $author$project$CatalogTable$isClosed = function (t) {
	return !_Utils_eq(t.V, $elm$core$Maybe$Nothing);
};
var $author$project$Catalog$notesView = function (notes) {
	if (!notes.$) {
		var n = notes.a;
		return $elm$core$String$isEmpty(
			$elm$core$String$trim(n)) ? $elm$html$Html$text('') : A2(
			$elm$html$Html$div,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('body-note')
				]),
			_List_fromArray(
				[
					$author$project$Catalog$rawHtml(n)
				]));
	} else {
		return $elm$html$Html$text('');
	}
};
var $author$project$Catalog$pillView = function (p) {
	return A2(
		$elm$html$Html$span,
		_List_fromArray(
			[
				$elm$html$Html$Attributes$class(
				'pill' + ((p.an === '') ? '' : (' ' + p.an)))
			]),
		_List_fromArray(
			[
				$elm$html$Html$text(p.bx)
			]));
};
var $author$project$Catalog$pillsRow = function (pills) {
	return $elm$core$List$isEmpty(pills) ? $elm$html$Html$text('') : A2(
		$elm$html$Html$div,
		_List_fromArray(
			[
				$elm$html$Html$Attributes$class('mt-1')
			]),
		_List_fromArray(
			[
				A2(
				$elm$html$Html$span,
				_List_fromArray(
					[
						$elm$html$Html$Attributes$class('tags')
					]),
				A2($elm$core$List$map, $author$project$Catalog$pillView, pills))
			]));
};
var $elm$html$Html$a = _VirtualDom_node('a');
var $author$project$CatalogTable$cardHref = function (uuid) {
	return '/card.html?id=' + uuid;
};
var $elm$html$Html$Attributes$href = function (url) {
	return A2(
		$elm$html$Html$Attributes$stringProperty,
		'href',
		_VirtualDom_noJavaScriptUri(url));
};
var $author$project$CatalogTable$isReference = function (t) {
	return A2($elm$core$List$member, 'reference', t.cj);
};
var $author$project$CatalogTable$titleView = function (t) {
	return $author$project$CatalogTable$isReference(t) ? A2(
		$elm$html$Html$a,
		_List_fromArray(
			[
				$elm$html$Html$Attributes$class('desc font-semibold'),
				$elm$html$Html$Attributes$href(
				$author$project$CatalogTable$cardHref(t.ac))
			]),
		_List_fromArray(
			[
				$elm$html$Html$text(t.bQ)
			])) : ($author$project$CatalogTable$isClosed(t) ? A2(
		$elm$html$Html$span,
		_List_fromArray(
			[
				$elm$html$Html$Attributes$class('desc font-semibold line-through text-fg-2')
			]),
		_List_fromArray(
			[
				$elm$html$Html$text(t.bQ)
			])) : A2(
		$elm$html$Html$span,
		_List_fromArray(
			[
				$elm$html$Html$Attributes$class('desc font-semibold')
			]),
		_List_fromArray(
			[
				$elm$html$Html$text(t.bQ)
			])));
};
var $elm$html$Html$tr = _VirtualDom_node('tr');
var $author$project$CatalogTable$rowWith = F4(
	function (leading, config, model, t) {
		var copyStage = A2(
			$elm$core$Maybe$andThen,
			function (_v0) {
				var uuid = _v0.a;
				var stage = _v0.b;
				return _Utils_eq(uuid, t.ac) ? $elm$core$Maybe$Just(stage) : $elm$core$Maybe$Nothing;
			},
			model.F);
		return A2(
			$elm$html$Html$tr,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class(t.bI)
				]),
			_Utils_ap(
				leading,
				_Utils_ap(
					_List_fromArray(
						[
							A2(
							$elm$html$Html$td,
							_List_fromArray(
								[
									$elm$html$Html$Attributes$class('c-copyid')
								]),
							_List_fromArray(
								[
									A3($author$project$Catalog$copyIdButton, $author$project$CatalogTable$CopyUuid, copyStage, t)
								])),
							A2(
							$elm$html$Html$td,
							_List_fromArray(
								[
									$elm$html$Html$Attributes$class('c-desc')
								]),
							_List_fromArray(
								[
									A2(
									$elm$html$Html$div,
									_List_fromArray(
										[
											$elm$html$Html$Attributes$class('desc-line')
										]),
									_List_fromArray(
										[
											$author$project$CatalogTable$titleView(t)
										])),
									$author$project$Catalog$flowCrumb(t),
									$author$project$CatalogTable$blockerLine(t),
									$author$project$Catalog$notesView(t.b3),
									$author$project$Catalog$pillsRow(t.b8),
									$author$project$Catalog$annotationsView(t.bG)
								])),
							A2(
							$elm$html$Html$td,
							_List_fromArray(
								[
									$elm$html$Html$Attributes$class('c-meta')
								]),
							_List_fromArray(
								[
									$author$project$Catalog$rawHtml(
									A2($elm$core$String$join, ' · ', t.b0))
								]))
						]),
					$author$project$CatalogTable$isClosed(t) ? _List_fromArray(
						[
							A2(
							$elm$html$Html$td,
							_List_fromArray(
								[
									$elm$html$Html$Attributes$class('c-default')
								]),
							_List_Nil),
							A2(
							$elm$html$Html$td,
							_List_fromArray(
								[
									$elm$html$Html$Attributes$class('c-actions')
								]),
							_List_Nil)
						]) : A3($author$project$CatalogTable$actionCells, config, model, t))));
	});
var $author$project$CatalogTable$rowView = $author$project$CatalogTable$rowWith(_List_Nil);
var $elm$html$Html$section = _VirtualDom_node('section');
var $elm$html$Html$table = _VirtualDom_node('table');
var $author$project$CatalogTable$noExtras = function (_v0) {
	return _List_Nil;
};
var $author$project$Dashboard$tableConfig = function (rowOpts) {
	return {aN: $author$project$CatalogTable$noExtras, bi: rowOpts};
};
var $author$project$Dashboard$inProgressSection = F2(
	function (state, tasks) {
		return A2(
			$elm$html$Html$section,
			_List_Nil,
			_List_fromArray(
				[
					A2(
					$elm$html$Html$h2,
					_List_Nil,
					_List_fromArray(
						[
							$elm$html$Html$text('In progress '),
							A2(
							$elm$html$Html$span,
							_List_fromArray(
								[
									$elm$html$Html$Attributes$class('count')
								]),
							_List_fromArray(
								[
									$elm$html$Html$text(
									$elm$core$String$fromInt(
										$elm$core$List$length(tasks)))
								]))
						])),
					A2(
					$elm$html$Html$table,
					_List_fromArray(
						[
							$elm$html$Html$Attributes$class('task-table')
						]),
					_List_fromArray(
						[
							A2(
							$elm$html$Html$map,
							$author$project$Dashboard$TableMsg,
							A2(
								$author$project$Catalog$keyedRows,
								A2(
									$author$project$CatalogTable$rowView,
									$author$project$Dashboard$tableConfig(
										{ap: false, ay: false}),
									state.p),
								tasks))
						]))
				]));
	});
var $author$project$Dashboard$activePager = function (v) {
	return {
		a3: A2(
			$elm$core$Maybe$withDefault,
			0,
			A2($elm$core$Dict$get, v.f, v.A)),
		Q: v.al
	};
};
var $author$project$ProjectScope$countListed = function (project) {
	return A2(
		$elm$core$Basics$composeR,
		$elm$core$List$filter(
			function (task) {
				return A2($author$project$ProjectScope$covers, project, task.v);
			}),
		$elm$core$List$length);
};
var $author$project$ProjectScope$countBadge = function (listedCount) {
	if (!listedCount.$) {
		var n = listedCount.a;
		return A2(
			$elm$html$Html$span,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('text-caption text-fg-2 tabular-nums')
				]),
			_List_fromArray(
				[
					$elm$html$Html$text(
					$elm$core$String$fromInt(n))
				]));
	} else {
		return $elm$html$Html$text('');
	}
};
var $author$project$Catalog$noProjectLabel = '(no project)';
var $author$project$ProjectScope$displayName = function (project) {
	return _Utils_eq(project, $author$project$Catalog$noProject) ? $author$project$Catalog$noProjectLabel : project;
};
var $author$project$ProjectScope$toggleButton = F3(
	function (name, pressed, msg) {
		return A2(
			$elm$html$Html$button,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$type_('button'),
					$elm$html$Html$Attributes$class(
					'tab-btn text-caption py-0.5 px-2' + (pressed ? ' active' : '')),
					A2(
					$elm$html$Html$Attributes$attribute,
					'aria-pressed',
					pressed ? 'true' : 'false'),
					$elm$html$Html$Events$onClick(msg)
				]),
			_List_fromArray(
				[
					$elm$html$Html$text(name)
				]));
	});
var $author$project$ProjectScope$projectRow = F4(
	function (msgs, scope, listedCount, project) {
		return A2(
			$elm$html$Html$li,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('flex items-center justify-between gap-3'),
					A2($elm$html$Html$Attributes$attribute, 'data-project', project)
				]),
			_List_fromArray(
				[
					A2(
					$elm$html$Html$span,
					_List_fromArray(
						[
							$elm$html$Html$Attributes$class('text-ui flex items-baseline gap-2 min-w-0')
						]),
					_List_fromArray(
						[
							A2(
							$elm$html$Html$span,
							_List_fromArray(
								[
									$elm$html$Html$Attributes$class('truncate')
								]),
							_List_fromArray(
								[
									$elm$html$Html$text(
									$author$project$ProjectScope$displayName(project))
								])),
							$author$project$ProjectScope$countBadge(listedCount)
						])),
					A2(
					$elm$html$Html$div,
					_List_fromArray(
						[
							$elm$html$Html$Attributes$class('flex gap-1')
						]),
					_List_fromArray(
						[
							A3(
							$author$project$ProjectScope$toggleButton,
							'Only',
							A2($elm$core$Set$member, project, scope.o),
							msgs.co(project)),
							A3(
							$author$project$ProjectScope$toggleButton,
							'Hide',
							A2($elm$core$Set$member, project, scope.s),
							msgs.cn(project))
						]))
				]));
	});
var $elm$html$Html$ul = _VirtualDom_node('ul');
var $author$project$ProjectScope$hereSection = F3(
	function (msgs, scope, here) {
		return A2(
			$elm$html$Html$ul,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('flex flex-col gap-1'),
					A2($elm$html$Html$Attributes$attribute, 'data-scope-group', 'here')
				]),
			$elm$core$List$isEmpty(here) ? _List_fromArray(
				[
					A2(
					$elm$html$Html$li,
					_List_fromArray(
						[
							$elm$html$Html$Attributes$class('text-caption text-em py-1')
						]),
					_List_fromArray(
						[
							$elm$html$Html$text('No project has tasks in this list.')
						]))
				]) : A2(
				$elm$core$List$map,
				function (_v0) {
					var p = _v0.a;
					var n = _v0.b;
					return A4(
						$author$project$ProjectScope$projectRow,
						msgs,
						scope,
						$elm$core$Maybe$Just(n),
						p);
				},
				here));
	});
var $author$project$ProjectScope$isActive = function (scope) {
	return !($elm$core$Set$isEmpty(scope.o) && $elm$core$Set$isEmpty(scope.s));
};
var $author$project$ProjectScope$isMarked = F2(
	function (scope, project) {
		return A2($elm$core$Set$member, project, scope.o) || A2($elm$core$Set$member, project, scope.s);
	});
var $author$project$ProjectScope$label = function (scope) {
	var part = F2(
		function (prefix, set) {
			return $elm$core$Set$isEmpty(set) ? _List_Nil : _List_fromArray(
				[
					_Utils_ap(
					prefix,
					A2(
						$elm$core$String$join,
						', ',
						A2(
							$elm$core$List$map,
							$author$project$ProjectScope$displayName,
							$elm$core$Set$toList(set))))
				]);
		});
	var _v0 = _Utils_ap(
		A2(part, 'only ', scope.o),
		A2(part, 'hiding ', scope.s));
	if (!_v0.b) {
		return 'All projects';
	} else {
		var parts = _v0;
		return A2($elm$core$String$join, ' · ', parts);
	}
};
var $author$project$ProjectScope$othersSection = F3(
	function (msgs, scope, others) {
		return $elm$core$List$isEmpty(others) ? $elm$html$Html$text('') : A3(
			$elm$html$Html$node,
			'details',
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('scope-others mt-2 border-t border-solid border-rule pt-2')
				]),
			_List_fromArray(
				[
					A3(
					$elm$html$Html$node,
					'summary',
					_List_fromArray(
						[
							$elm$html$Html$Attributes$class('text-caption text-em cursor-pointer py-1')
						]),
					_List_fromArray(
						[
							$elm$html$Html$text(
							$elm$core$String$fromInt(
								$elm$core$List$length(others)) + ' more with nothing in this list')
						])),
					A2(
					$elm$html$Html$ul,
					_List_fromArray(
						[
							$elm$html$Html$Attributes$class('flex flex-col gap-1 mt-1')
						]),
					A2(
						$elm$core$List$map,
						A3($author$project$ProjectScope$projectRow, msgs, scope, $elm$core$Maybe$Nothing),
						others))
				]));
	});
var $elm$core$List$partition = F2(
	function (pred, list) {
		var step = F2(
			function (x, _v0) {
				var trues = _v0.a;
				var falses = _v0.b;
				return pred(x) ? _Utils_Tuple2(
					A2($elm$core$List$cons, x, trues),
					falses) : _Utils_Tuple2(
					trues,
					A2($elm$core$List$cons, x, falses));
			});
		return A3(
			$elm$core$List$foldr,
			step,
			_Utils_Tuple2(_List_Nil, _List_Nil),
			list);
	});
var $elm$virtual_dom$VirtualDom$property = F2(
	function (key, value) {
		return A2(
			_VirtualDom_property,
			_VirtualDom_noInnerHtmlOrFormAction(key),
			_VirtualDom_noJavaScriptOrHtmlJson(value));
	});
var $elm$html$Html$Attributes$property = $elm$virtual_dom$VirtualDom$property;
var $elm$virtual_dom$VirtualDom$style = _VirtualDom_style;
var $elm$html$Html$Attributes$style = $elm$virtual_dom$VirtualDom$style;
var $author$project$ProjectScope$control = F5(
	function (msgs, open, scope, opts, listed) {
		var projects = _Utils_ap(
			opts.ak,
			opts.ai ? _List_fromArray(
				[$author$project$Catalog$noProject]) : _List_Nil);
		var counted = A2(
			$elm$core$List$map,
			function (p) {
				return _Utils_Tuple2(
					p,
					A2($author$project$ProjectScope$countListed, p, listed));
			},
			projects);
		var _v0 = A2(
			$elm$core$List$partition,
			function (_v1) {
				var p = _v1.a;
				var n = _v1.b;
				return (n > 0) || A2($author$project$ProjectScope$isMarked, scope, p);
			},
			counted);
		var here = _v0.a;
		var others = _v0.b;
		return A2(
			$elm$html$Html$div,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('inline-flex items-center gap-2 text-caption text-em')
				]),
			_List_fromArray(
				[
					$elm$html$Html$text('projects'),
					A3(
					$elm$html$Html$node,
					'details',
					_List_fromArray(
						[
							$elm$html$Html$Attributes$class($author$project$ProjectScope$panelClass + ' relative'),
							A2(
							$elm$html$Html$Attributes$property,
							'open',
							$elm$json$Json$Encode$bool(open))
						]),
					_List_fromArray(
						[
							A3(
							$elm$html$Html$node,
							'summary',
							_List_fromArray(
								[
									$elm$html$Html$Attributes$class('input w-auto text-ui py-2 px-3 cursor-pointer list-none'),
									A2(
									$elm$html$Html$Events$preventDefaultOn,
									'click',
									$elm$json$Json$Decode$succeed(
										_Utils_Tuple2(
											msgs.ce(!open),
											true)))
								]),
							_List_fromArray(
								[
									$elm$html$Html$text(
									$author$project$ProjectScope$label(scope))
								])),
							A2(
							$elm$html$Html$div,
							_List_fromArray(
								[
									$elm$html$Html$Attributes$class('absolute left-0 top-full mt-1 z-20 text-fg min-w-64 max-h-96 overflow-auto border border-solid border-rule rounded-2 bg-bg p-2'),
									A2($elm$html$Html$Attributes$style, 'box-shadow', 'var(--shadow-lg)')
								]),
							_List_fromArray(
								[
									A3($author$project$ProjectScope$hereSection, msgs, scope, here),
									A3(
									$author$project$ProjectScope$othersSection,
									msgs,
									scope,
									A2($elm$core$List$map, $elm$core$Tuple$first, others)),
									A2(
									$elm$html$Html$button,
									_List_fromArray(
										[
											$elm$html$Html$Attributes$type_('button'),
											$elm$html$Html$Attributes$class('input w-full text-ui py-1 px-3 mt-2 disabled:opacity-40'),
											$elm$html$Html$Events$onClick(msgs.bK),
											$elm$html$Html$Attributes$disabled(
											!$author$project$ProjectScope$isActive(scope))
										]),
									_List_fromArray(
										[
											$elm$html$Html$text('Show all')
										]))
								]))
						]))
				]));
	});
var $author$project$Dashboard$chipStates = _Utils_ap(
	$author$project$Dashboard$states,
	_List_fromArray(
		[$author$project$Dashboard$allState]));
var $author$project$Dashboard$SetState = function (a) {
	return {$: 2, a: a};
};
var $author$project$Dashboard$stateLabel = function (s) {
	switch (s) {
		case 'next':
			return 'Next';
		case 'inbox':
			return 'Inbox';
		case 'waiting':
			return 'Waiting';
		case 'someday':
			return 'Someday';
		case 'tickler':
			return 'Tickler';
		case 'all':
			return 'All';
		default:
			return s;
	}
};
var $author$project$Dashboard$stateChip = F3(
	function (v, counts, s) {
		return A2(
			$elm$html$Html$button,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class(
					'tab-btn' + (_Utils_eq(s, v.f) ? ' active' : '')),
					$elm$html$Html$Attributes$type_('button'),
					$elm$html$Html$Events$onClick(
					$author$project$Dashboard$SetState(s))
				]),
			_List_fromArray(
				[
					$elm$html$Html$text(
					$author$project$Dashboard$stateLabel(s) + ' '),
					A2(
					$elm$html$Html$span,
					_List_fromArray(
						[
							$elm$html$Html$Attributes$class('count')
						]),
					_List_fromArray(
						[
							$elm$html$Html$text(
							$elm$core$String$fromInt(
								A2(
									$elm$core$Maybe$withDefault,
									0,
									A2($elm$core$Dict$get, s, counts))))
						]))
				]));
	});
var $author$project$Dashboard$filterBar = F2(
	function (v, counts) {
		return A2(
			$elm$html$Html$div,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('flex gap-1')
				]),
			A2(
				$elm$core$List$map,
				A2($author$project$Dashboard$stateChip, v, counts),
				$author$project$Dashboard$chipStates));
	});
var $author$project$CatalogTable$filtersActive = function (f) {
	return !_Utils_eq(f, $author$project$CatalogTable$defaultFilters);
};
var $elm$html$Html$label = _VirtualDom_node('label');
var $author$project$Catalog$controlLabel = F2(
	function (name, body) {
		return A2(
			$elm$html$Html$label,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('inline-flex items-center gap-2 min-w-0 max-w-full text-caption text-em')
				]),
			A2(
				$elm$core$List$cons,
				$elm$html$Html$text(name),
				body));
	});
var $author$project$Catalog$searchControlWith = F3(
	function (placeholder, toMsg, query) {
		return A2(
			$author$project$Catalog$controlLabel,
			'search',
			_List_fromArray(
				[
					A2(
					$elm$html$Html$div,
					_List_fromArray(
						[
							$elm$html$Html$Attributes$class('relative')
						]),
					_List_fromArray(
						[
							A2(
							$elm$html$Html$input,
							_List_fromArray(
								[
									$elm$html$Html$Attributes$class('input w-56 text-ui py-2 pl-3 pr-8'),
									$elm$html$Html$Attributes$type_('text'),
									$elm$html$Html$Attributes$placeholder(placeholder),
									$elm$html$Html$Attributes$autocomplete(false),
									$elm$html$Html$Attributes$value(query),
									$elm$html$Html$Events$onInput(toMsg)
								]),
							_List_Nil),
							(query !== '') ? A2(
							$elm$html$Html$button,
							_List_fromArray(
								[
									$elm$html$Html$Attributes$class('absolute inset-y-0 right-2 flex items-center text-fg-2 hover:text-fg'),
									$elm$html$Html$Attributes$type_('button'),
									A2($elm$html$Html$Attributes$attribute, 'aria-label', 'clear search'),
									$elm$html$Html$Events$onClick(
									toMsg(''))
								]),
							_List_fromArray(
								[
									$elm$html$Html$text('×')
								])) : $elm$html$Html$text('')
						]))
				]));
	});
var $author$project$Catalog$searchControl = $author$project$Catalog$searchControlWith('desc or notes…');
var $elm$html$Html$option = _VirtualDom_node('option');
var $elm$html$Html$select = _VirtualDom_node('select');
var $author$project$Catalog$selectInput = F2(
	function (toMsg, options) {
		return A2(
			$elm$html$Html$select,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('input w-auto min-w-0 max-w-full truncate text-ui py-2 pl-3 pr-10'),
					$elm$html$Html$Events$onInput(toMsg)
				]),
			options);
	});
var $elm$html$Html$Attributes$selected = $elm$html$Html$Attributes$boolProperty('selected');
var $author$project$Catalog$selectControl = F4(
	function (name, toMsg, options, current) {
		return A2(
			$author$project$Catalog$controlLabel,
			name,
			_List_fromArray(
				[
					A2(
					$author$project$Catalog$selectInput,
					toMsg,
					A2(
						$elm$core$List$map,
						function (_v0) {
							var v = _v0.a;
							var l = _v0.b;
							return A2(
								$elm$html$Html$option,
								_List_fromArray(
									[
										$elm$html$Html$Attributes$value(v),
										$elm$html$Html$Attributes$selected(
										_Utils_eq(v, current))
									]),
								_List_fromArray(
									[
										$elm$html$Html$text(l)
									]));
						},
						options))
				]));
	});
var $author$project$Catalog$sortControl = $author$project$Catalog$selectControl('sort');
var $author$project$CatalogTable$sortLabel = function (s) {
	switch (s) {
		case 'rank':
			return 'Rank';
		case 'due':
			return 'Due';
		case 'project':
			return 'Project';
		case 'urgency':
			return 'Urgency';
		default:
			return s;
	}
};
var $author$project$CatalogTable$sorts = _List_fromArray(
	[$author$project$CatalogTable$rankSort, 'due', 'project', 'urgency']);
var $author$project$CatalogTable$sortOptions = A2(
	$elm$core$List$map,
	function (s) {
		return _Utils_Tuple2(
			s,
			$author$project$CatalogTable$sortLabel(s));
	},
	$author$project$CatalogTable$sorts);
var $author$project$Catalog$tagControl = F3(
	function (toMsg, current, tags) {
		return A2(
			$author$project$Catalog$controlLabel,
			'tag',
			_List_fromArray(
				[
					A2(
					$author$project$Catalog$selectInput,
					toMsg,
					A2(
						$elm$core$List$cons,
						A2(
							$elm$html$Html$option,
							_List_fromArray(
								[
									$elm$html$Html$Attributes$value(''),
									$elm$html$Html$Attributes$selected(
									_Utils_eq(current, $elm$core$Maybe$Nothing))
								]),
							_List_fromArray(
								[
									$elm$html$Html$text('All tags')
								])),
						A2(
							$elm$core$List$map,
							function (t) {
								return A2(
									$elm$html$Html$option,
									_List_fromArray(
										[
											$elm$html$Html$Attributes$value(t),
											$elm$html$Html$Attributes$selected(
											_Utils_eq(
												current,
												$elm$core$Maybe$Just(t)))
										]),
									_List_fromArray(
										[
											$elm$html$Html$text(t)
										]));
							},
							tags)))
				]));
	});
var $author$project$CatalogTable$filterControlsWith = F4(
	function (projectControl, msgs, f, tags) {
		return A2(
			$elm$html$Html$div,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('flex flex-wrap items-center gap-4 pb-2')
				]),
			_List_fromArray(
				[
					A2($author$project$Catalog$searchControl, msgs.bn, f.au),
					projectControl,
					A3($author$project$Catalog$tagControl, msgs.bq, f.bu, tags),
					A3($author$project$Catalog$sortControl, msgs.bp, $author$project$CatalogTable$sortOptions, f.Z),
					A2(
					$elm$html$Html$button,
					_List_fromArray(
						[
							$elm$html$Html$Attributes$type_('button'),
							$elm$html$Html$Attributes$class('input w-auto text-ui py-2 px-3 disabled:opacity-40'),
							$elm$html$Html$Events$onClick(msgs.bf),
							$elm$html$Html$Attributes$disabled(
							!$author$project$CatalogTable$filtersActive(f))
						]),
					_List_fromArray(
						[
							$elm$html$Html$text('Reset')
						]))
				]));
	});
var $author$project$Catalog$filterLabel = F3(
	function (v, opts, tags) {
		return A2(
			$elm$core$String$join,
			', ',
			A2(
				$elm$core$List$filterMap,
				$elm$core$Basics$identity,
				_List_fromArray(
					[
						A2(
						$elm$core$Maybe$map,
						function (p) {
							return 'in ' + (_Utils_eq(p, $author$project$Catalog$noProject) ? $author$project$Catalog$noProjectLabel : p);
						},
						A2($author$project$Catalog$effectiveProject, v.v, opts)),
						A2(
						$elm$core$Maybe$map,
						function (t) {
							return 'tagged ' + t;
						},
						A2($author$project$Catalog$effectiveTag, v.bu, tags)),
						($elm$core$String$trim(v.au) !== '') ? $elm$core$Maybe$Just(
						'matching \u0022' + ($elm$core$String$trim(v.au) + '\u0022')) : $elm$core$Maybe$Nothing
					])));
	});
var $author$project$Dashboard$ResetFilters = {$: 10};
var $author$project$Dashboard$SetQuery = function (a) {
	return {$: 9, a: a};
};
var $author$project$Dashboard$SetSort = function (a) {
	return {$: 8, a: a};
};
var $author$project$Dashboard$SetTag = function (a) {
	return {$: 7, a: a};
};
var $author$project$Dashboard$filterMsgs = {bf: $author$project$Dashboard$ResetFilters, bn: $author$project$Dashboard$SetQuery, bp: $author$project$Dashboard$SetSort, bq: $author$project$Dashboard$SetTag};
var $author$project$Dashboard$filteredCounts = function (state) {
	return A3(
		$elm$core$List$foldl,
		F2(
			function (s, acc) {
				var v = state.d;
				var rows = A3($author$project$Dashboard$rowsForState, state.d.y, s, state.k);
				return function (n) {
					return A3($elm$core$Dict$insert, s, n, acc);
				}(
					$elm$core$List$length(
						A4(
							$author$project$Catalog$applyFilters,
							$author$project$Dashboard$activeFilters(
								_Utils_update(
									v,
									{f: s})),
							$author$project$Catalog$projectOptions(rows),
							$author$project$Catalog$tagOptions(rows),
							rows)));
			}),
		$elm$core$Dict$empty,
		$author$project$Dashboard$chipStates);
};
var $elm$core$List$drop = F2(
	function (n, list) {
		drop:
		while (true) {
			if (n <= 0) {
				return list;
			} else {
				if (!list.b) {
					return list;
				} else {
					var x = list.a;
					var xs = list.b;
					var $temp$n = n - 1,
						$temp$list = xs;
					n = $temp$n;
					list = $temp$list;
					continue drop;
				}
			}
		}
	});
var $elm$core$Basics$clamp = F3(
	function (low, high, number) {
		return (_Utils_cmp(number, low) < 0) ? low : ((_Utils_cmp(number, high) > 0) ? high : number);
	});
var $author$project$CatalogTable$pageCount = F2(
	function (size, total) {
		if (!size.$) {
			var n = size.a;
			return A2($elm$core$Basics$max, 1, (((total + n) - 1) / n) | 0);
		} else {
			return 1;
		}
	});
var $author$project$CatalogTable$openPage = F2(
	function (pager, total) {
		return A3(
			$elm$core$Basics$clamp,
			0,
			A2($author$project$CatalogTable$pageCount, pager.Q, total) - 1,
			pager.a3);
	});
var $elm$core$List$takeReverse = F3(
	function (n, list, kept) {
		takeReverse:
		while (true) {
			if (n <= 0) {
				return kept;
			} else {
				if (!list.b) {
					return kept;
				} else {
					var x = list.a;
					var xs = list.b;
					var $temp$n = n - 1,
						$temp$list = xs,
						$temp$kept = A2($elm$core$List$cons, x, kept);
					n = $temp$n;
					list = $temp$list;
					kept = $temp$kept;
					continue takeReverse;
				}
			}
		}
	});
var $elm$core$List$takeTailRec = F2(
	function (n, list) {
		return $elm$core$List$reverse(
			A3($elm$core$List$takeReverse, n, list, _List_Nil));
	});
var $elm$core$List$takeFast = F3(
	function (ctr, n, list) {
		if (n <= 0) {
			return _List_Nil;
		} else {
			var _v0 = _Utils_Tuple2(n, list);
			_v0$1:
			while (true) {
				_v0$5:
				while (true) {
					if (!_v0.b.b) {
						return list;
					} else {
						if (_v0.b.b.b) {
							switch (_v0.a) {
								case 1:
									break _v0$1;
								case 2:
									var _v2 = _v0.b;
									var x = _v2.a;
									var _v3 = _v2.b;
									var y = _v3.a;
									return _List_fromArray(
										[x, y]);
								case 3:
									if (_v0.b.b.b.b) {
										var _v4 = _v0.b;
										var x = _v4.a;
										var _v5 = _v4.b;
										var y = _v5.a;
										var _v6 = _v5.b;
										var z = _v6.a;
										return _List_fromArray(
											[x, y, z]);
									} else {
										break _v0$5;
									}
								default:
									if (_v0.b.b.b.b && _v0.b.b.b.b.b) {
										var _v7 = _v0.b;
										var x = _v7.a;
										var _v8 = _v7.b;
										var y = _v8.a;
										var _v9 = _v8.b;
										var z = _v9.a;
										var _v10 = _v9.b;
										var w = _v10.a;
										var tl = _v10.b;
										return (ctr > 1000) ? A2(
											$elm$core$List$cons,
											x,
											A2(
												$elm$core$List$cons,
												y,
												A2(
													$elm$core$List$cons,
													z,
													A2(
														$elm$core$List$cons,
														w,
														A2($elm$core$List$takeTailRec, n - 4, tl))))) : A2(
											$elm$core$List$cons,
											x,
											A2(
												$elm$core$List$cons,
												y,
												A2(
													$elm$core$List$cons,
													z,
													A2(
														$elm$core$List$cons,
														w,
														A3($elm$core$List$takeFast, ctr + 1, n - 4, tl)))));
									} else {
										break _v0$5;
									}
							}
						} else {
							if (_v0.a === 1) {
								break _v0$1;
							} else {
								break _v0$5;
							}
						}
					}
				}
				return list;
			}
			var _v1 = _v0.b;
			var x = _v1.a;
			return _List_fromArray(
				[x]);
		}
	});
var $elm$core$List$take = F2(
	function (n, list) {
		return A3($elm$core$List$takeFast, 0, n, list);
	});
var $author$project$CatalogTable$pageSlice = F2(
	function (pager, rows) {
		var _v0 = pager.Q;
		if (!_v0.$) {
			var n = _v0.a;
			return A2(
				$elm$core$List$take,
				n,
				A2(
					$elm$core$List$drop,
					A2(
						$author$project$CatalogTable$openPage,
						pager,
						$elm$core$List$length(rows)) * n,
					rows));
		} else {
			return rows;
		}
	});
var $author$project$CatalogTable$pageStep = F4(
	function (glyph, label, msg, enabled) {
		return A2(
			$elm$html$Html$button,
			_Utils_ap(
				_List_fromArray(
					[
						$elm$html$Html$Attributes$type_('button'),
						$elm$html$Html$Attributes$class('input w-auto text-ui py-2 px-3 disabled:opacity-40'),
						A2($elm$html$Html$Attributes$attribute, 'aria-label', label),
						$elm$html$Html$Attributes$disabled(!enabled)
					]),
				enabled ? _List_fromArray(
					[
						$elm$html$Html$Events$onClick(msg)
					]) : _List_Nil),
			_List_fromArray(
				[
					$elm$html$Html$text(glyph)
				]));
	});
var $author$project$CatalogTable$pageSizeLabel = function (size) {
	if (!size.$) {
		var n = size.a;
		return $elm$core$String$fromInt(n) + ' per page';
	} else {
		return 'All';
	}
};
var $author$project$CatalogTable$sizeMenu = F2(
	function (setSize, current) {
		return A4(
			$author$project$Catalog$selectControl,
			'rows',
			A2(
				$elm$core$Basics$composeR,
				$author$project$CatalogTable$pageSizeFromKey,
				A2(
					$elm$core$Basics$composeR,
					$elm$core$Maybe$withDefault($author$project$CatalogTable$defaultPageSize),
					setSize)),
			A2(
				$elm$core$List$map,
				function (size) {
					return _Utils_Tuple2(
						$author$project$CatalogTable$pageSizeKey(size),
						$author$project$CatalogTable$pageSizeLabel(size));
				},
				$author$project$CatalogTable$pageSizes),
			$author$project$CatalogTable$pageSizeKey(current));
	});
var $author$project$CatalogTable$pagerControls = F3(
	function (msgs, pager, total) {
		var page = A2($author$project$CatalogTable$openPage, pager, total);
		var lastPage = A2($author$project$CatalogTable$pageCount, pager.Q, total) - 1;
		var _v0 = function () {
			var _v1 = pager.Q;
			if (!_v1.$) {
				var n = _v1.a;
				return _Utils_Tuple2(
					page * n,
					A2($elm$core$Basics$min, n, total - (page * n)));
			} else {
				return _Utils_Tuple2(0, total);
			}
		}();
		var first = _v0.a;
		var onPage = _v0.b;
		var range = (!total) ? '0 of 0' : ($elm$core$String$fromInt(first + 1) + ('–' + ($elm$core$String$fromInt(first + onPage) + (' of ' + $elm$core$String$fromInt(total)))));
		return A2(
			$elm$html$Html$div,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('pager flex flex-wrap items-center justify-end gap-3 pt-3')
				]),
			_List_fromArray(
				[
					A2($author$project$CatalogTable$sizeMenu, msgs.bo, pager.Q),
					A2(
					$elm$html$Html$span,
					_List_fromArray(
						[
							$elm$html$Html$Attributes$class('pager-range text-ui text-fg-2')
						]),
					_List_fromArray(
						[
							$elm$html$Html$text(range)
						])),
					A4(
					$author$project$CatalogTable$pageStep,
					'‹',
					'Previous page',
					msgs.aw(page - 1),
					page > 0),
					A4(
					$author$project$CatalogTable$pageStep,
					'›',
					'Next page',
					msgs.aw(page + 1),
					_Utils_cmp(page, lastPage) < 0)
				]));
	});
var $author$project$Dashboard$SetPage = function (a) {
	return {$: 12, a: a};
};
var $author$project$Dashboard$SetPageSize = function (a) {
	return {$: 11, a: a};
};
var $author$project$Dashboard$pagerMsgs = {aw: $author$project$Dashboard$SetPage, bo: $author$project$Dashboard$SetPageSize};
var $author$project$CatalogTable$After = function (a) {
	return {$: 1, a: a};
};
var $author$project$CatalogTable$Before = function (a) {
	return {$: 0, a: a};
};
var $author$project$CatalogTable$Move = F2(
	function (a, b) {
		return {$: 17, a: a, b: b};
	});
var $elm$core$List$singleton = function (value) {
	return _List_fromArray(
		[value]);
};
var $elm$html$Html$Attributes$title = $elm$html$Html$Attributes$stringProperty('title');
var $author$project$CatalogTable$moveBtn = F3(
	function (iconName, label, msg) {
		return A2(
			$elm$html$Html$button,
			_Utils_ap(
				_List_fromArray(
					[
						$elm$html$Html$Attributes$class('btn ghost move-btn'),
						$elm$html$Html$Attributes$type_('button'),
						A2($elm$html$Html$Attributes$attribute, 'aria-label', label),
						$elm$html$Html$Attributes$title(label),
						$elm$html$Html$Attributes$disabled(
						_Utils_eq(msg, $elm$core$Maybe$Nothing))
					]),
				A2(
					$elm$core$Maybe$withDefault,
					_List_Nil,
					A2(
						$elm$core$Maybe$map,
						A2($elm$core$Basics$composeR, $elm$html$Html$Events$onClick, $elm$core$List$singleton),
						msg))),
			_List_fromArray(
				[
					$author$project$Ui$icon(iconName)
				]));
	});
var $author$project$CatalogTable$moveCell = F2(
	function (around, t) {
		var n = A2(
			$elm$core$Maybe$withDefault,
			{ad: $elm$core$Maybe$Nothing, ag: $elm$core$Maybe$Nothing},
			around);
		return A2(
			$elm$html$Html$td,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('c-move')
				]),
			_List_fromArray(
				[
					A3(
					$author$project$CatalogTable$moveBtn,
					'chevron-up',
					'Move up',
					A2(
						$elm$core$Maybe$map,
						A2(
							$elm$core$Basics$composeL,
							$author$project$CatalogTable$Move(t.ac),
							$author$project$CatalogTable$Before),
						n.ad)),
					A3(
					$author$project$CatalogTable$moveBtn,
					'chevron-down',
					'Move down',
					A2(
						$elm$core$Maybe$map,
						A2(
							$elm$core$Basics$composeL,
							$author$project$CatalogTable$Move(t.ac),
							$author$project$CatalogTable$After),
						n.ag))
				]));
	});
var $elm$core$List$map3 = _List_map3;
var $author$project$CatalogTable$neighbours = function (ordered) {
	var ids = A2(
		$elm$core$List$map,
		function ($) {
			return $.ac;
		},
		ordered);
	var belows = _Utils_ap(
		A2(
			$elm$core$List$drop,
			1,
			A2($elm$core$List$map, $elm$core$Maybe$Just, ids)),
		_List_fromArray(
			[$elm$core$Maybe$Nothing]));
	var aboves = A2(
		$elm$core$List$cons,
		$elm$core$Maybe$Nothing,
		A2($elm$core$List$map, $elm$core$Maybe$Just, ids));
	return $elm$core$Dict$fromList(
		A4(
			$elm$core$List$map3,
			F3(
				function (id, a, b) {
					return _Utils_Tuple2(
						id,
						{ad: a, ag: b});
				}),
			ids,
			aboves,
			belows));
};
var $author$project$CatalogTable$rankedTableView = F4(
	function (config, model, ordered, shown) {
		var around = $author$project$CatalogTable$neighbours(ordered);
		return A2(
			$elm$html$Html$table,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('task-table')
				]),
			_List_fromArray(
				[
					A2(
					$author$project$Catalog$keyedRows,
					function (t) {
						return A4(
							$author$project$CatalogTable$rowWith,
							_List_fromArray(
								[
									A2(
									$author$project$CatalogTable$moveCell,
									A2($elm$core$Dict$get, t.ac, around),
									t)
								]),
							config,
							model,
							t);
					},
					shown)
				]));
	});
var $author$project$Dashboard$ClearScope = {$: 5};
var $author$project$Dashboard$ToggleHidden = function (a) {
	return {$: 4, a: a};
};
var $author$project$Dashboard$ToggleOnly = function (a) {
	return {$: 3, a: a};
};
var $author$project$Dashboard$scopeMsgs = {bK: $author$project$Dashboard$ClearScope, ce: $author$project$Dashboard$SetScopeOpen, cn: $author$project$Dashboard$ToggleHidden, co: $author$project$Dashboard$ToggleOnly};
var $author$project$Dashboard$scopeOptions = function (state) {
	return $author$project$Catalog$projectOptions(
		A2($author$project$Dashboard$bucketRows, $author$project$Dashboard$allState, state.k));
};
var $author$project$CatalogTable$sortsByRank = function (f) {
	return _Utils_eq(f.Z, $author$project$CatalogTable$rankSort);
};
var $author$project$CatalogTable$tableView = F3(
	function (config, model, rows) {
		return A2(
			$elm$html$Html$table,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('task-table')
				]),
			_List_fromArray(
				[
					A2(
					$author$project$Catalog$keyedRows,
					A2($author$project$CatalogTable$rowView, config, model),
					rows)
				]));
	});
var $author$project$Dashboard$listSection = F2(
	function (state, tags) {
		var stateNoun = _Utils_eq(state.d.f, $author$project$Dashboard$allState) ? 'tasks' : ($author$project$Dashboard$stateLabel(state.d.f) + ' tasks');
		var rows = $author$project$Dashboard$catalogRows(state);
		var rowOpts = {ap: state.d.f === 'someday', ay: state.d.f !== 'next'};
		var pager = $author$project$Dashboard$activePager(state.d);
		var shown = A2($author$project$CatalogTable$pageSlice, pager, rows);
		var af = $author$project$Dashboard$activeFilters(state.d);
		var filterLabel = A2(
			$elm$core$String$join,
			', ',
			A2(
				$elm$core$List$filter,
				$elm$core$Basics$neq(''),
				_List_fromArray(
					[
						$author$project$ProjectScope$isActive(state.d.y) ? ('in ' + $author$project$ProjectScope$label(state.d.y)) : '',
						A3(
						$author$project$Catalog$filterLabel,
						af,
						$author$project$Catalog$projectOptions(_List_Nil),
						tags)
					])));
		var body = $elm$core$List$isEmpty(rows) ? A2(
			$elm$html$Html$div,
			_List_fromArray(
				[
					$elm$html$Html$Attributes$class('tab-empty')
				]),
			_List_fromArray(
				[
					$elm$html$Html$text(
					'No ' + (stateNoun + (((filterLabel === '') ? '' : (' ' + filterLabel)) + '.')))
				])) : ($author$project$CatalogTable$sortsByRank(af) ? A2(
			$elm$html$Html$map,
			$author$project$Dashboard$TableMsg,
			A4(
				$author$project$CatalogTable$rankedTableView,
				$author$project$Dashboard$tableConfig(rowOpts),
				state.p,
				rows,
				shown)) : A2(
			$elm$html$Html$map,
			$author$project$Dashboard$TableMsg,
			A3(
				$author$project$CatalogTable$tableView,
				$author$project$Dashboard$tableConfig(rowOpts),
				state.p,
				shown)));
		return A2(
			$elm$html$Html$section,
			_List_Nil,
			_List_fromArray(
				[
					A2(
					$elm$html$Html$h2,
					_List_Nil,
					_List_fromArray(
						[
							$elm$html$Html$text('Catalog')
						])),
					A2(
					$elm$html$Html$div,
					_List_fromArray(
						[
							$elm$html$Html$Attributes$class('flex flex-wrap items-end justify-between gap-4 mb-5 border-b border-rule')
						]),
					_List_fromArray(
						[
							A2(
							$author$project$Dashboard$filterBar,
							state.d,
							$author$project$Dashboard$filteredCounts(state)),
							A4(
							$author$project$CatalogTable$filterControlsWith,
							A5(
								$author$project$ProjectScope$control,
								$author$project$Dashboard$scopeMsgs,
								state.d.Y,
								state.d.y,
								$author$project$Dashboard$scopeOptions(state),
								A2($author$project$Dashboard$bucketRows, state.d.f, state.k)),
							$author$project$Dashboard$filterMsgs,
							af,
							tags)
						])),
					body,
					$elm$core$List$isEmpty(rows) ? $elm$html$Html$text('') : A3(
					$author$project$CatalogTable$pagerControls,
					$author$project$Dashboard$pagerMsgs,
					pager,
					$elm$core$List$length(rows))
				]));
	});
var $elm$html$Html$p = _VirtualDom_node('p');
var $elm$html$Html$strong = _VirtualDom_node('strong');
var $author$project$Dashboard$view = function (model) {
	switch (model.$) {
		case 0:
			return A2(
				$elm$html$Html$div,
				_List_fromArray(
					[
						$elm$html$Html$Attributes$class('toolbar')
					]),
				_List_fromArray(
					[
						A2(
						$elm$html$Html$strong,
						_List_Nil,
						_List_fromArray(
							[
								$elm$html$Html$text('Loading…')
							]))
					]));
		case 1:
			var message = model.a;
			return $author$project$Ui$bannerView(
				$author$project$Ui$warn(message));
		default:
			var state = model.a;
			var tags = $author$project$Catalog$tagOptions(
				A3($author$project$Dashboard$rowsForState, state.d.y, state.d.f, state.k));
			var activeRows = A2(
				$author$project$Catalog$filterByQuery,
				$author$project$Dashboard$activeFilters(state.d).au,
				state.J.bw);
			return A2(
				$elm$html$Html$div,
				_List_fromArray(
					[
						$elm$html$Html$Attributes$class('stack')
					]),
				_List_fromArray(
					[
						A2(
						$elm$html$Html$p,
						_List_fromArray(
							[
								$elm$html$Html$Attributes$class('text-fg-2')
							]),
						_List_fromArray(
							[
								$elm$html$Html$text(state.G)
							])),
						function () {
						var _v1 = state.p.af;
						if (!_v1.$) {
							var b = _v1.a;
							return $author$project$Ui$bannerView(b);
						} else {
							return $author$project$Ui$hiddenBannerView;
						}
					}(),
						$elm$core$List$isEmpty(activeRows) ? $elm$html$Html$text('') : A2($author$project$Dashboard$inProgressSection, state, activeRows),
						A2($author$project$Dashboard$listSection, state, tags)
					]));
	}
};
var $author$project$Dashboard$main = $elm$browser$Browser$element(
	{bZ: $author$project$Dashboard$init, ci: $author$project$Dashboard$subscriptions, cq: $author$project$Dashboard$update, d: $author$project$Dashboard$view});
_Platform_export({'Dashboard':{'init':$author$project$Dashboard$main($elm$json$Json$Decode$value)(0)}});}(this));