# Spatter

A Drizzle-like, compile-time type-safe SQL query builder and schema toolkit for the [Blood](https://github.com/anomalyco/blood) programming language.

Just like Drizzle, you only touch dialect-specific modules (`spatter.pg`, `spatter.mysql`, and future `spatter.sqlite`) when **defining schemas and DDL**. All query building (`spatter.select`, `spatter.insert`, `spatter.update`, `spatter.delete`) and operators (`spatter.eq`, `spatter.and`, `spatter.ilike`, `spatter.jsonb_contains`, `spatter.set_values`, ...) live under top-level `spatter.*` and infer the dialect, row type, insert model, and update patch directly from your table handle (`User.table()`).

Spatter sits on top of Blood's first-party `sql` service seam (`sql.Db`, `sql.Val`, `sql.Row`, `sql.Query`), giving you:

- **Drizzle-style `.{ ... }` inserts & updates**: `@derive(spatter.pg.Table)` and `@derive(spatter.mysql.Table)` emit `{T}.New` and `{T}.Patch` with field defaults, so `.values(.{ email: "ada@acme.com" })` enforces required columns at compile time, omits `serial` / `identity` / `auto_increment` / `default_sql` / `Option<T>` columns automatically, and `.set(.{ views: .Set(10), bio: .Clear })` rejects `NULL` on `NOT NULL` columns at compile time.
- **Compile-time column & expression typing** via phantom-typed `spatter.Column<D, T>` and `spatter.Expr<D, T>` — comparing an `i64` column against a `str`, or mixing columns from different dialects, fails at compile time.
- **Compile-time dialect capability gating** via `spatter.Dialect` and capability marker traits (`SupportsReturning`, `SupportsOnConflict`, `SupportsOnDuplicateKey`, `SupportsInsertIgnore`, `SupportsIlike`, `SupportsNullsOrder`, `SupportsDistinctOn`, `SupportsRowLock`, `SupportsUpdateFrom`, `SupportsSchemaQualifier`, `SupportsJsonb`, `SupportsRegex`).
- **PostgreSQL (`spatter.pg`) & MySQL (`spatter.mysql`) ready today**, designed so `spatter.sqlite` plugs into the exact same core builders.
- **Drizzle-style programmatic schema & DDL builders** for PostgreSQL (`BIGSERIAL`, `JSONB`, `GIN`/`BTREE`/partial indexes) and MySQL (`AUTO_INCREMENT`, `UNSIGNED`, `ENUM`, `ON UPDATE CURRENT_TIMESTAMP`, InnoDB table-level `FOREIGN KEY`, `ENGINE`/`CHARSET`/`COLLATE`).
- **Full SQL builder coverage**: `SELECT` (CTEs, `DISTINCT` / `DISTINCT ON`, `INNER`/`LEFT`/`RIGHT`/`FULL`/`CROSS` joins, `WHERE`, `GROUP BY`, `HAVING`, `ORDER BY` + `NULLS FIRST`/`LAST`, `LIMIT`/`OFFSET`, `FOR UPDATE`/`FOR SHARE`, subqueries), `INSERT` (single & batch `.{ ... }` with automatic column union, `DEFAULT VALUES` / MySQL `() VALUES ()`, `INSERT IGNORE`, `ON CONFLICT DO NOTHING / DO UPDATE`, `ON DUPLICATE KEY UPDATE`, `RETURNING`), `UPDATE` (`.{ ... }` patches, SQL expressions, `FROM`, unbounded guard, `RETURNING`), and `DELETE` (unbounded guard, `RETURNING`).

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

`@derive(spatter.pg.Table)` (and `@derive(spatter.mysql.Table)`) emits:
- `User.table()` -> `spatter.Table<D, User, User.New, User.Patch>` and `User.table_as("u")`
- `User.Cols` (`User.cols()`, `User.as_alias("u")`) with phantom-typed `spatter.Column<D, FieldTy>` fields
- `User.New` (`impl spatter.InsertRow`) — required fields stay required; `serial`, `identity`, `auto_increment`, `default_sql`, and `Option<T>` fields default to `.None`
- `User.Patch` (`impl spatter.PatchRow`) — non-null fields use `spatter.Field<T>` (`.Unchanged`, `.Set(v)`, `.Default`); nullable fields use `spatter.NullableField<T>` (adding `.Clear`)
- `User.pk()`, `User.table_name()`, `User.schema_name()`, `User.pk_column()`, `User.column_names()`
- `User.create_table_sql()` and `User.drop_table_sql(opts)`
- `impl spatter.<dialect>.Table`, `impl spatter.TableMeta`, and `impl sql.Row`

### 2. Query, Insert, Update, Delete (zero dialect prefix)

```blood
let u = User.cols()

// Typed SELECT (dialect + row type inferred from User.table())
let users = spatter.select(User.table())
    .filter(spatter.and(u.views.gte(10), u.email.ilike("%@acme.com")))
    .order(spatter.desc_nulls_last(u.views))
    .limit(20)
    .all()?

// INSERT with `.{ ... }` — serial `id`, nullable `bio`, defaulted `views` can be omitted
let saved = spatter.insert(User.table())
    .values(.{ email: "ada@acme.com" })
    .returning_one()?

// Batch INSERT with `.{ ... }` + upsert (computes column union automatically)
let batch = spatter.insert(User.table())
    .values_many([
        .{ email: "ada@acme.com" },
        .{ email: "grace@acme.com", bio: .Some("compiler"), views: .Some(5) },
    ])
    .on_conflict_do_update(["email"], [spatter.set_excluded(u.bio)])
    .returning_rows()?

// UPDATE with `.{ ... }` patch (omitted fields stay `.Unchanged`; `.Clear` is compile-time gated to nullable columns)
let changed = spatter.update(User.table())
    .set(.{ bio: .Clear, views: .Set(10) })
    .filter(u.id.eq(saved.id))
    .exec()?

// Combine `.set(.{ ... })` with SQL expressions like `views = views + 1`
let bumped = spatter.update(User.table())
    .set(.{ bio: .Set("active") })
    .set_expr(u.views, spatter.add_i64(u.views, 1))
    .filter(u.id.eq(saved.id))
    .returning_one()?

// DELETE with RETURNING
let deleted = spatter.delete(User.table())
    .filter(u.id.eq(saved.id))
    .returning_opt()?

// Scalar aggregate query
let total = spatter.select_scalar(User.table(), spatter.count_all())
    .scalar()?
```

### 3. MySQL (`spatter.mysql`)

Swap `@derive(spatter.pg.Table)` for `@derive(spatter.mysql.Table)` and use the exact same `spatter.*` query builders — backtick quoting, `?` placeholders, `INSERT IGNORE`, and `ON DUPLICATE KEY UPDATE` are inferred automatically, while Postgres-only clauses like `.returning_one()` or `.ilike()` fail at compile time:

```blood
@derive(spatter.mysql.Table, Eq, Show)
@spatter.mysql.Table(name: "customers", engine: "InnoDB", charset: "utf8mb4")
pub struct Customer {
    @spatter.mysql.Table(pk: true, auto_increment: true, unsigned: true)
    pub id: i64,
    @spatter.mysql.Table(unique: true)
    pub email: str,
    pub note: Option<str>,
    @spatter.mysql.Table(default_sql: "0")
    pub credits: i64,
}

let c = Customer.cols()

// Batch upsert with ON DUPLICATE KEY UPDATE (`VALUES(...)`)
let n = spatter.insert(Customer.table())
    .values_many([
        .{ email: "ada@shop.dev" },
        .{ email: "grace@shop.dev", note: .Some("vip"), credits: .Some(50) },
    ])
    .on_duplicate_key_update([spatter.set_values(c.note), spatter.set(c.credits, 100)])
    .exec()?

// INSERT IGNORE INTO
let ignored = spatter.insert(Customer.table())
    .ignore()
    .values(.{ email: "ada@shop.dev" })
    .exec()?

// Typed UPDATE patch with backticks and `?` placeholders
let changed = spatter.update(Customer.table())
    .set(.{ note: .Clear, credits: .Set(25) })
    .filter(c.id.eq(1))
    .exec()?
```

### 4. Programmatic Schema & Index DDL

```blood
// PostgreSQL
let posts = spatter.pg.schema_table("blog", "posts", [
    spatter.pg.bigserial("id").primary_key(),
    spatter.pg.bigint("author_id").not_null().references("users", "id"),
    spatter.pg.varchar("slug", 200).not_null().unique(),
    spatter.pg.jsonb("meta").not_null().default_sql("'{}'::jsonb"),
    spatter.pg.timestamptz("created_at").not_null().default_sql("now()"),
])
let pg_ddl = spatter.pg.create_table_sql(posts)?

// MySQL (emits InnoDB table-level FOREIGN KEY constraints + ENGINE/CHARSET)
let products = spatter.mysql.mysql_table("products", [
    spatter.mysql.serial("id").primary_key(),
    spatter.mysql.varchar("sku", 64).not_null().unique(),
    spatter.mysql.decimal("price", 10, 2).not_null().default_sql("0.00"),
    spatter.mysql.mysql_enum("status", ["draft", "live", "archived"]).not_null(),
    spatter.mysql.timestamp("updated_at").not_null().default_sql("CURRENT_TIMESTAMP").on_update_now(),
    spatter.mysql.bigint("owner_id").unsigned().not_null().references_with("customers", "id", .Some(.Cascade), .None),
])
let products = spatter.mysql.with_engine(move products, "InnoDB")
let products = spatter.mysql.with_charset(move products, "utf8mb4")
let mysql_ddl = spatter.mysql.create_table_sql(products)?
```

## Multi-Dialect Architecture

Spatter separates the dialect-agnostic query AST and fluent builders (`namespace spatter`) from dialect schema/DDL modules (`namespace spatter.pg`, `namespace spatter.mysql`):

| Capability | `spatter.pg` | `spatter.mysql` | `spatter.sqlite` (planned) |
|---|---|---|---|
| Quoting | `"ident"` | `` `ident` `` | `"ident"` |
| Placeholders | `$1, $2, ...` | `?` | `?` |
| Empty-row insert | `DEFAULT VALUES` | `() VALUES ()` | `DEFAULT VALUES` |
| `SupportsReturning` | Yes | No (compile error) | Yes |
| `SupportsOnConflict` | Yes | No (compile error) | Yes |
| `SupportsOnDuplicateKey` | No (compile error) | Yes | No (compile error) |
| `SupportsInsertIgnore` | No (compile error) | Yes | No (compile error) |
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
