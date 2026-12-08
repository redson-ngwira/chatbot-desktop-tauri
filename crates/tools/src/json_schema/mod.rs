//! json_schema — seam for deeper JSON Schema validation.
//!
//! Currently validation of tool arguments lives in
//! [`crate::ToolRegistry::validate_args`] and goes no further than
//! checking that the arguments parse as a JSON object; it does not
//! consult each spec's `input_schema_json`. Fuller schema-shape
//! validation (required fields, types, `additionalProperties`) is
//! reserved for this module when a real validator is introduced.
