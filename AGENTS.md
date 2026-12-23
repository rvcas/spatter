# Spatter

Drizzle-like type-safe SQL query builder for [Blood](https://github.com/anomalyco/blood), built over Blood's `sql` service interface.

## Layout

- `src/dialect.blood` — `spatter.Dialect`, capability marker traits (`SupportsReturning`, `SupportsOnConflict`, `SupportsOnDuplicateKey`, `SupportsIlike`, `SupportsNullsOrder`, `SupportsDistinctOn`, `SupportsRowLock`, `SupportsUpdateFrom`, `SupportsSchemaQualifier`, `SupportsJsonb`, `SupportsRegex`), and identifier validation.
- `src/sql_ast.blood` — dialect-neutral `SqlFragment` / `SqlPart` AST, `BuiltQuery` (with single-type-param `.all<R>()`, `.one<R>()`, `.opt<R>()`, `.scalar<R>()`, `.exec()`, `.returning_*<R>()`), and `SqlWriter` with UTF-8-safe `$N` rebasing.
- `src/schema.blood` — dialect-agnostic DDL model (`SchemaTable`, `SchemaColumn`, `ForeignKey`, `IndexDef`, `DropOptions`).
- `src/table.blood` — `spatter.TableMeta`, typed `spatter.Table<D, T>` handle, `TableRef<D>`, `Column<D, T>`, `SelectItem<D>`, `Assignment<D>`, `OrderBy<D>`.
- `src/expr.blood` — phantom-typed `Expr<D, T>`, operators (including capability-gated `ilike`, `jsonb_*`, `regex_*`), aggregates, and fluent `Column`/`Expr` methods.
- `src/select.blood`, `src/insert.blood`, `src/update.blood`, `src/delete.blood` — top-level table-driven `spatter.select`, `spatter.select_cols`, `spatter.select_scalar`, `spatter.insert`, `spatter.update`, `spatter.delete` builders and `sql.Db` execution helpers.
- `src/pg/` — PostgreSQL dialect (`spatter.pg.Pg`), column/schema builders, DDL renderer, `spatter.pg.Table`, and `@derive(spatter.pg.Table)`.

## Workflow

```sh
blood test     # inner loop
blood check    # type & ownership check across all definitions
blood lint     # zero-warning lint gate
```

## Conventions

- Keep all query builders and operators in top-level `namespace spatter`, inferring dialect `D` and row type `T` from `spatter.Table<D, T>` (`User.table()`). Keep dialect modules (`spatter.pg`, and future `spatter.mysql` / `spatter.sqlite`) focused on schema definitions, DDL, and dialect traits.
- Validate all SQL identifiers via `spatter.validate_ident` / `spatter.is_valid_ident` and bind all user values via `sql.Val`.
- Write `pub` on exported items/fields and `priv` on internal helpers. Keep `blood check` and `blood lint` clean with zero warnings.
