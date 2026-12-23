# Spatter

Drizzle-like type-safe SQL query builder for [Blood](https://github.com/anomalyco/blood), built over Blood's `sql` service interface.

## Layout

- `src/dialect.blood` — `spatter.Dialect`, capability marker traits (`SupportsReturning`, `SupportsOnConflict`, `SupportsOnDuplicateKey`, `SupportsIlike`, `SupportsNullsOrder`, `SupportsDistinctOn`, `SupportsRowLock`, `SupportsUpdateFrom`, `SupportsSchemaQualifier`), and identifier validation.
- `src/sql_ast.blood` — dialect-neutral `SqlFragment` / `SqlPart` AST, `BuiltQuery`, and `SqlWriter` with UTF-8-safe `$N` rebasing.
- `src/schema.blood` — dialect-agnostic DDL model (`SchemaTable`, `SchemaColumn`, `ForeignKey`, `IndexDef`, `DropOptions`).
- `src/table.blood` — `spatter.TableMeta`, `TableRef<D>`, `Column<D, T>`, `SelectItem<D>`, `Assignment<D>`, `OrderBy<D>`.
- `src/expr.blood` — phantom-typed `Expr<D, T>`, operators, aggregates, and fluent `Column`/`Expr` methods.
- `src/select.blood`, `src/insert.blood`, `src/update.blood`, `src/delete.blood` — fluent query builders and `sql.Db` execution helpers.
- `src/pg/` — PostgreSQL dialect (`spatter.pg.Pg`), column/schema builders, DDL renderer, `spatter.pg.Table`, and `@derive(spatter.pg.Table)`.

## Workflow

```sh
blood test     # inner loop
blood check    # type & ownership check across all definitions
blood lint     # zero-warning lint gate
```

## Conventions

- Keep core builders in `namespace spatter` dialect-agnostic; gate dialect-specific SQL behind capability traits so `spatter.mysql` and `spatter.sqlite` plug in cleanly without breaking `spatter.pg`.
- Validate all SQL identifiers via `spatter.validate_ident` / `spatter.is_valid_ident` and bind all user values via `sql.Val`.
- Write `pub` on exported items/fields and `priv` on internal helpers. Keep `blood check` and `blood lint` clean with zero warnings.
