module.exports = grammar({
  name: "nwiki",

  extras: ($) => [/\s/],

  conflicts: ($) => [
    [$._expression, $.type_reference],
    [$._expression, $.member_expression],
  ],

  rules: {
    source_file: ($) => repeat($._top),

    _top: ($) =>
      choice(
        $.line_comment,
        $.block_comment,
        $.doc_comment,
        $.import_statement,
        $.props_block,
        $.type_definition,
        $.stub_block,
        $.types_marker,
        $.template_block,
        $.top_level_call
      ),

    line_comment: ($) => token(seq("//", /[^\n]*/)),
    block_comment: ($) => token(seq("/*", /[^*]*\*+([^/*][^*]*\*+)*/, "/")),
    doc_comment: ($) => token(seq("///", /[^\n]*/)),

    import_statement: ($) =>
      seq(
        "import",
        field("name", $.identifier),
        "from",
        field("path", $.string)
      ),

    props_block: ($) =>
      seq("props", "{", repeat($._shape_field), "}"),

    type_definition: ($) =>
      seq("type", field("name", $.identifier), "{", repeat($._shape_field), "}"),

    stub_block: ($) => seq("stub", "{", repeat($.stub_entry), "}"),

    types_marker: ($) => seq("<", "types", "/>"),

    template_block: ($) =>
      seq(
        "<",
        "template",
        ">",
        repeat($._template_item),
        "</",
        "template",
        ">"
      ),

    _template_item: ($) =>
      choice(
        $.html_comment,
        $.element,
        $.self_closing_element,
        $.if_let_statement,
        $.text
      ),

    html_comment: ($) => token(seq("<!--", /[^-]*(-[^-]+)*/, "-->")),

    element: ($) =>
      seq(
        "<",
        field("name", $.tag_name),
        repeat($.attribute),
        ">",
        repeat($._template_item),
        "</",
        field("close_name", $.tag_name),
        ">"
      ),

    self_closing_element: ($) =>
      seq("<", field("name", $.tag_name), repeat($.attribute), "/>"),

    attribute: ($) =>
      seq(
        field("name", $.attribute_name),
        "=",
        field("value", $._attribute_value)
      ),

  attribute_name: ($) => /[A-Za-z_][\w-]*/,

    tag_name: ($) => /[A-Za-z_][\w-]*/,

    _attribute_value: ($) =>
      choice(
        $.string,
        $.enum_case,
        $.boolean,
        $.type_constructor,
        $.identifier,
        $.member_expression,
        $.null_coalesce,
        $.interpolation
      ),

    enum_case: ($) => seq(".", /[A-Za-z_][\w-]*/),

    boolean: ($) => choice("true", "false"),

    type_constructor: ($) =>
      seq(
        field("type", $.type_name),
        "(",
        optional($._constructor_args),
        ")"
      ),

    type_name: ($) =>
      choice(
        "HexColor",
        "RgbaColor",
        "LayoutLength",
        "TextSize",
        "Spacing",
        "Border",
        "ColorStop",
        "LinearGradient",
        "RepeatingLinearGradient",
        "RadialGradient",
        "ConicGradient",
        "Date",
        "CommonFrame",
        $.identifier
      ),

    _constructor_args: ($) => prec.left(repeat1(seq($._expression, optional(",")))),

    member_expression: ($) =>
      seq(field("object", $.identifier), ".", field("property", $.identifier)),

    null_coalesce: ($) =>
      seq(field("left", $._expression), "??", field("right", $.string)),

    interpolation: ($) => seq("${", $._expression, "}"),

    if_let_statement: ($) =>
      seq(
        "if",
        "let",
        field("binding", $.identifier),
        "=",
        field("source", $.member_expression),
        "{",
        repeat($._template_item),
        "}",
        "else",
        "{",
        repeat($._template_item),
        "}"
      ),

    top_level_call: ($) =>
      seq(
        field("callee", $.call_name),
        "(",
        optional($._call_args),
        ")"
      ),

    call_name: ($) =>
      choice(
        "document",
        "category",
        "include",
        "includeFrame",
        "frame",
        "stub",
        "import",
        "age",
        "dday"
      ),

    _call_args: ($) =>
      repeat1(choice($.string, $.enum_case, $.type_constructor, $.identifier, $._named_arg)),

    _named_arg: ($) => seq($.identifier, "=", $._expression),

    _shape_field: ($) =>
      seq(
        field("name", $.identifier),
        optional("?"),
        ":",
        field("type", $.type_reference),
        optional(",")
      ),

    type_reference: ($) =>
      choice(
        "string",
        "bool",
        $.identifier,
        seq("[", $.type_reference, "]")
      ),

    stub_entry: ($) =>
      seq(
        field("key", $.identifier),
        ":",
        field("value", choice($.string, $.stub_object, $.stub_list)),
        optional(",")
      ),

    stub_object: ($) => seq("{", repeat($.stub_entry), "}"),
    stub_list: ($) => seq("[", repeat(choice($.string, $.stub_object)), "]"),

    string: ($) => choice(seq('"', /[^"]*/, '"'), seq("'", /[^']*/, "'")),

    identifier: ($) => /[A-Za-z_][\w]*/,

    _expression: ($) =>
      choice(
        $.string,
        $.member_expression,
        $.identifier,
        $.enum_case,
        $.type_constructor,
        $.null_coalesce,
        $.interpolation
      ),

    text: ($) => /[^\s<{}][^\n<]*/,
  },
});