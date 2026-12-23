# Spatter

A Drizzle-like, compile-time type-safe SQL query builder and schema toolkit for the [Blood](https://github.com/anomalyco/blood) programming language.

Just like Drizzle, you only touch dialect-specific modules (`spatter.pg`, and future `spatter.mysql` / `spatter.sqlite`) when **defining schemas and DDL**. All query building (`spatter.select`, `spatter.insert`, `spatter.update`, `spatter.delete`) and operators (`spatter.eq`, `spatter.and`, `spatter.ilike`, `spatter.jsonb_contains`, ...) live under top-level `spatter.*` and infer the dialect and row type directly from your table handle (`User.table()`).

Spatter sits on top of Blood's first-party `sql` service seam (`sql.Db`, `sql.Val`, `sql.Row`, `sql.Query`), giving you:

- **Compile-time column & expression typing** via phantom-typed `spatter.Column<D, T>` and `spatter.Expr<D, T>` — comparing an `i64` column against a `str`, or mixing columns from different dialects, fails at compile time.
- **Compile-time dialect capability gating** via `spatter.Dialect` and capability marker traits (`SupportsReturning`, `SupportsOnConflict`, `SupportsOnDuplicateKey`, `SupportsIlike`, `SupportsNullsOrder`, `SupportsDistinctOn`, `SupportsRowLock`, `SupportsUpdateFrom`, `SupportsSchemaQualifier`, `SupportsJsonb`, `SupportsRegex`).
- **PostgreSQL first (`spatter.pg`)**, designed from day one so `spatter.mysql` and `spatter.sqlite` plug into the exact same core builders.
- **Zero-boilerplate `@derive(spatter.pg.Table)`** generating typed table handles (`T.table()`, `T.table_as(...)`), column handles (`T.cols()`, `T.as_alias(...)`), `CREATE TABLE` / `DROP TABLE` DDL, `T.to_values(row)`, `impl spatter.TableMeta`, and `impl sql.Row`.
- **Drizzle-style programmatic schema & DDL builders** for PostgreSQL tables, foreign keys, composite keys, constraints, and `GIN` / `BTREE` / partial indexes.
- **Full SQL builder coverage**: `SELECT` (CTEs, `DISTINCT` / `DISTINCT ON`, `INNER`/`LEFT`/`RIGHT`/`FULL`/`CROSS` joins, `WHERE`, `GROUP BY`, `HAVING`, `ORDER BY` + `NULLS FIRST`/`LAST`, `LIMIT`/`OFFSET`, `FOR UPDATE`/`FOR SHARE`, subqueries), `INSERT` (single & batch, `DEFAULT VALUES`, `ON CONFLICT DO NOTHING / DO UPDATE`, `RETURNING`), `UPDATE` (typed `SET`, expression `SET`, `FROM`, unbounded guard, `RETURNING`), and `DELETE` (unbounded guard, `RETURNING`).

## Installation

Add `spatter` to your Blood project:

```sh
blood pkg add github:rvcas/spatter --branch main --caps Clock
blood pkg lock
```

To execute queries against PostgreSQL, also add Blood's `sql` and `sql.pg` packages (`blood pkg add sql.pg`).

## Quickstart (PostgreSQL)

### 1. Define tables with `@derive(spatter.pg.Table)`

```blood
@derive(spatter.pg.Table, Eq, Show)
@spatter.pg.Table(name: "users", schema: "app")
pub struct User {
    @spatter.pg.Table(pk: true, serial: true)
    pub id: i64,
    @spatter.pg.Table(unique: true, col_type: "varchar(255)")
    pub email: str,
    pub bio: Option<str>,
    @spatter.pg.Table(default_sql: "0")
    pub views: i64,
}
```

`@derive(spatter.pg.Table)` emits:
- `User.table()` -> `spatter.Table<spatter.pg.Pg, User>` and `User.table_as("u")`
- `User.Cols` with `spatter.Column<spatter.pg.Pg, FieldTy>` fields
- `User.cols()` and `User.as_alias("u")`
- `User.pk()`, `User.table_name()`, `User.schema_name()`, `User.pk_column()`, `User.column_names()`
- `User.create_table_sql()` and `User.drop_table_sql(opts)`
- `User.to_values(row)`
- `impl spatter.pg.Table`, `impl spatter.TableMeta`, and `impl sql.Row`

### 2. Query, Join, Upsert, Update, Delete (zero `pg.` prefix)

```blood
let u = User.cols()

// Typed SELECT (dialect + row type inferred from User.table())
let users = spatter.select(User.table())
    .filter(spatter.and(u.views.gte(10), u.email.ilike("%@acme.com")))
    .order(spatter.desc_nulls_last(u.views))
    .limit(20)
    .all()?

// INSERT ... ON CONFLICT DO UPDATE ... RETURNING
let saved = spatter.insert(User.table())
    .set(u.email, "ada@acme.com")
    .set_null(u.bio)
    .set(u.views, 1)
    .on_conflict_do_update(["email"], [spatter.set_excluded(u.bio)])
    .returning_one()?

// UPDATE with typed expression & unbounded safety guard
let updated = spatter.update(User.table())
    .set_expr(u.views, spatter.add_i64(u.views, 1))
    .filter(u.id.eq(saved.id))
    .exec()?

// DELETE with RETURNING
let deleted = spatter.delete(User.table())
    .filter(u.id.eq(saved.id))
    .returning_opt()?

// Scalar aggregate query
let total = spatter.select_scalar(User.table(), spatter.count_all())
    .scalar()?
```

### 3. Programmatic Schema & Index DDL

```blood
let posts = spatter.pg.schema_table("blog", "posts", [
    spatter.pg.bigserial("id").primary_key(),
    spatter.pg.bigint("author_id").not_null().references("users", "id"),
    spatter.pg.varchar("slug", 200).not_null().unique(),
    spatter.pg.jsonb("meta").not_null().default_sql("'{}'::jsonb"),
    spatter.pg.timestamptz("created_at").not_null().default_sql("now()"),
])
let ddl = spatter.pg.create_table_sql(posts)?
```

## Multi-Dialect Architecture

Spatter separates the dialect-agnostic query AST and fluent builders (`namespace spatter`) from dialect schema/DDL modules (`namespace spatter.pg`):

| Capability | `spatter.pg` (now) | `spatter.mysql` (planned) | `spatter.sqlite` (planned) |
|---|---|---|---|
| Quoting | `"ident"` | `` `ident` `` | `"ident"` |
| Placeholders | `$1, $2, ...` | `?` | `?` |
| `SupportsReturning` | Yes | No (compile error) | Yes |
| `SupportsOnConflict` | Yes | No (compile error) | Yes |
| `SupportsOnDuplicateKey` | No (compile error) | Yes | No (compile error) |
| `SupportsIlike` | Yes | No | No |
| `SupportsNullsOrder` | Yes | No | Yes |
| `SupportsDistinctOn` | Yes | No | No |
| `SupportsRowLock` | Yes | Yes | No |
| `SupportsUpdateFrom` | Yes | No | Yes |
| `SupportsSchemaQualifier` | Yes | No | No |
| `SupportsJsonb` | Yes | No | No |
| `SupportsRegex` | Yes | No | No |

Adding a new dialect only requires defining a zero-sized marker struct implementing `spatter.Dialect` + the relevant capability traits, dialect DDL helpers, and a `@derive(spatter.<dialect>.Table)` macro — all core query builders (`spatter.select`, `spatter.insert`, `spatter.update`, `spatter.delete`, `Expr`, `Column`, `Table`, `SqlWriter`) are already dialect-generic.

## Development

```sh
blood check
blood lint
blood test
```

## License

MIT
