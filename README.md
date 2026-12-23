# Spatter

A Drizzle-like, compile-time type-safe SQL query builder and schema toolkit for the [Blood](https://github.com/anomalyco/blood) programming language.

Just like Drizzle, you only touch dialect-specific modules (`spatter.pg`, `spatter.mysql`, `spatter.sqlite`) when **defining schemas and DDL**. All query building (`spatter.select`, `spatter.insert`, `spatter.update`, `spatter.delete`) and operators (`spatter.eq`, `spatter.and`, `spatter.ilike`, `spatter.jsonb_contains`, `spatter.set_values`, ...) live under top-level `spatter.*` and infer the dialect, row type, insert model, and update patch directly from your table handle (`User.table()`).

Spatter sits on top of Blood's first-party `sql` service seam (`sql.Db`, `sql.Val`, `sql.Row`, `sql.Query`), giving you:

- **Drizzle-style `.{ ... }` inserts, updates & custom projections**: `@derive(spatter.{pg,mysql,sqlite}.Table)` emits `{T}.New`, `{T}.Patch`, and `{T}.select()` / `{T}.insert()` / `{T}.update()` / `{T}.delete()` shortcuts, while `@derive(spatter.Projection)` emits `{R}.select(.{ field: col.pick(), ... }).from(Table.table())` with compile-time field completeness, type-checking, automatic `AS` aliasing, and direct `.all()?` / `.one()?` / `.opt()?` / `.first()?` decoding.
- **Fluent column & expression operators** (`u.views.gte(10).and(u.email.ilike("%@acme.com"))`, `u.views.desc_nulls_last()`, `t.id.count().gte(1)`) alongside top-level `spatter.*` functions, all phantom-typed on `Column<D, T>` and `Expr<D, T>`.
- **Compile-time dialect capability gating** via `spatter.Dialect` and capability marker traits (`SupportsReturning`, `SupportsOnConflict`, `SupportsOnDuplicateKey`, `SupportsInsertIgnore`, `SupportsInsertOrConflict`, `SupportsIlike`, `SupportsNullsOrder`, `SupportsDistinctOn`, `SupportsRowLock`, `SupportsUpdateFrom`, `SupportsSchemaQualifier`, `SupportsJsonb`, `SupportsRegex`).
- **PostgreSQL (`spatter.pg`), MySQL (`spatter.mysql`), and SQLite (`spatter.sqlite`) out of the box**, all sharing one dialect-generic query core.
- **Drizzle-style programmatic schema & DDL builders** for PostgreSQL (`BIGSERIAL`, `JSONB`, `GIN`/`BTREE`/partial indexes), MySQL (`AUTO_INCREMENT`, `UNSIGNED`, `ENUM`, `ON UPDATE CURRENT_TIMESTAMP`, InnoDB table-level `FOREIGN KEY`, `ENGINE`/`CHARSET`/`COLLATE`), and SQLite (`INTEGER PRIMARY KEY AUTOINCREMENT`, `STRICT`, `WITHOUT ROWID`, partial indexes).
- **Full SQL builder coverage**: `SELECT` (CTEs, `DISTINCT` / `DISTINCT ON`, `INNER`/`LEFT`/`RIGHT`/`FULL`/`CROSS` joins, `WHERE`, `GROUP BY`, `HAVING`, `ORDER BY` + `NULLS FIRST`/`LAST`, `LIMIT`/`OFFSET`, `FOR UPDATE`/`FOR SHARE`, subqueries, `.all()` / `.one()` / `.opt()` / `.first()`), `INSERT` (single & batch `.{ ... }` with automatic column union, `DEFAULT VALUES` / MySQL `() VALUES ()`, `INSERT IGNORE`, `INSERT OR IGNORE` / `OR REPLACE`, `ON CONFLICT DO NOTHING / DO UPDATE`, `ON DUPLICATE KEY UPDATE`, `RETURNING`), `UPDATE` (`.{ ... }` patches, SQL expressions, `FROM`, unbounded guard, `RETURNING`), and `DELETE` (unbounded guard, `RETURNING`).

## Installation

Add `spatter` to your Blood project:

```sh
blood pkg add github:rvcas/spatter --branch main --caps Clock
blood pkg lock
```

To execute queries against a database, also add the matching Blood `sql` driver (`blood pkg add sql.pg` or `blood pkg add sql.sqlite`).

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

`@derive(spatter.<dialect>.Table)` (`pg`, `mysql`, or `sqlite`) emits:
- `User.table()` -> `spatter.Table<D, User, User.New, User.Patch>` and `User.table_as("u")`
- `User.select()`, `User.insert()`, `User.update()`, `User.delete()` builder shortcuts (equivalent to `spatter.select(User.table())`, etc.)
- `User.Cols` (`User.cols()`, `User.as_alias("u")`) with phantom-typed `spatter.Column<D, FieldTy>` fields
- `User.New` (`impl spatter.InsertRow`) — required fields stay required; `serial`, `identity`, `auto_increment`, `default_sql`, and `Option<T>` fields default to `.None`
- `User.Patch` (`impl spatter.PatchRow`) — non-null fields use `spatter.Field<T>` (`.Unchanged`, `.Set(v)`, `.Default`); nullable fields use `spatter.NullableField<T>` (adding `.Clear`)
- `User.pk()`, `User.table_name()`, `User.schema_name()`, `User.pk_column()`, `User.column_names()`
- `User.create_table_sql()` and `User.drop_table_sql(opts)`
- `impl spatter.<dialect>.Table`, `impl spatter.TableMeta`, and `impl sql.Row`

### 2. Query, Insert, Update, Delete & Custom Projections

```blood
let u = User.cols()

// Typed SELECT (use either `User.select()` or `spatter.select(User.table())`)
let users = User.select()
    .filter(u.views.gte(10).and(u.email.ilike("%@acme.com")))
    .order(u.views.desc_nulls_last())
    .limit(20)
    .all()?

// Single-row lookups: `.one()` (strictly 1), `.opt()` (0 or 1), `.first()` (auto LIMIT 1)
let top_user: Option<User> = User.select()
    .order(u.views.desc())
    .first()?

// Typed custom projection via `@derive(spatter.Projection)` + `.{ ... }`
@derive(spatter.Projection, Eq, Show)
pub struct UserCard {
    pub email: str,
    pub bio: Option<str>,
    @spatter.Projection(column: "total_views")
    pub views: i64,
}

let cards: Vec<UserCard> = UserCard.select(.{
    email: u.email.lower().pick(),
    bio: u.bio.pick(),
    views: u.views.pick(),
})
    .from(User.table())
    .filter(u.views.gte(10))
    .order(u.views.desc())
    .all()?

// INSERT with `.{ ... }` — serial `id`, nullable `bio`, defaulted `views` can be omitted
let saved = User.insert()
    .values(.{ email: "ada@acme.com" })
    .returning_one()?

// Batch INSERT with `.{ ... }` + upsert (computes column union automatically)
let batch = User.insert()
    .values_many([
        .{ email: "ada@acme.com" },
        .{ email: "grace@acme.com", bio: .Some("compiler"), views: .Some(5) },
    ])
    .on_conflict_do_update(["email"], [spatter.set_excluded(u.bio)])
    .returning_rows()?

// UPDATE with `.{ ... }` patch (omitted fields stay `.Unchanged`; `.Clear` is compile-time gated to nullable columns)
let changed = User.update()
    .set(.{ bio: .Clear, views: .Set(10) })
    .filter(u.id.eq(saved.id))
    .exec()?

// Combine `.set(.{ ... })` with fluent SQL expressions like `views = views + 1`
let bumped = User.update()
    .set(.{ bio: .Set("active") })
    .set_expr(u.views, u.views.add_i64(1))
    .filter(u.id.eq(saved.id))
    .returning_one()?

// DELETE with RETURNING
let deleted = User.delete()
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

### 4. SQLite (`spatter.sqlite`)

Swap in `@derive(spatter.sqlite.Table)` for SQLite 3.35+ (`STRICT`, `WITHOUT ROWID`, `INTEGER PRIMARY KEY AUTOINCREMENT`, `RETURNING`, `ON CONFLICT`, `INSERT OR IGNORE`/`OR REPLACE`, `NULLS FIRST`/`LAST`, `UPDATE ... FROM`), while `FOR UPDATE`, `ILIKE`, and `ON DUPLICATE KEY UPDATE` are rejected at compile time:

```blood
@derive(spatter.sqlite.Table, Eq, Show)
@spatter.sqlite.Table(name: "notes", strict: true)
pub struct Note {
    @spatter.sqlite.Table(pk: true, auto_increment: true)
    pub id: i64,
    @spatter.sqlite.Table(unique: true)
    pub slug: str,
    pub body: Option<str>,
    @spatter.sqlite.Table(default_sql: "0")
    pub pinned: bool,
}

let n = Note.cols()

// INSERT with `.{ ... }` + ON CONFLICT DO UPDATE + RETURNING (SQLite 3.35+)
let saved = spatter.insert(Note.table())
    .values(.{ slug: "hello-sqlite", body: .Some("fast") })
    .on_conflict_do_update(["slug"], [spatter.set_excluded(n.body)])
    .returning_one()?

// INSERT OR REPLACE INTO
let replaced = spatter.insert(Note.table())
    .or_replace()
    .values(.{ slug: "hello-sqlite", body: .Some("updated") })
    .returning_one()?

// Typed UPDATE patch + RETURNING
let updated = spatter.update(Note.table())
    .set(.{ body: .Clear, pinned: .Set(true) })
    .filter(n.id.eq(saved.id))
    .returning_one()?
```

### 5. Programmatic Schema & Index DDL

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

// SQLite (STRICT + partial index)
let sessions = spatter.sqlite.with_strict(spatter.sqlite.sqlite_table("sessions", [
    spatter.sqlite.integer("id").auto_increment(),
    spatter.sqlite.text("token").not_null().unique(),
    spatter.sqlite.boolean("revoked").not_null().default_sql("0"),
]))
let sessions = spatter.sqlite.with_index(
    move sessions,
    spatter.sqlite.partial_index("idx_active_sessions", "sessions", ["token"], "revoked = 0"),
)
let sqlite_ddls = spatter.sqlite.table_ddl_statements(sessions)?
```

## Multi-Dialect Architecture

Spatter separates the dialect-agnostic query AST and fluent builders (`namespace spatter`) from dialect schema/DDL modules (`namespace spatter.pg`, `namespace spatter.mysql`, `namespace spatter.sqlite`):

| Capability | `spatter.pg` | `spatter.mysql` | `spatter.sqlite` |
|---|---|---|---|
| Quoting | `"ident"` | `` `ident` `` | `"ident"` |
| Placeholders | `$1, $2, ...` | `?` | `?` |
| Empty-row insert | `DEFAULT VALUES` | `() VALUES ()` | `DEFAULT VALUES` |
| `SET col = DEFAULT` | Yes | Yes | No (rejected) |
| `SupportsReturning` | Yes | No (compile error) | Yes |
| `SupportsOnConflict` | Yes | No (compile error) | Yes |
| `SupportsOnDuplicateKey` | No (compile error) | Yes | No (compile error) |
| `SupportsInsertIgnore` | No (compile error) | Yes | No (compile error) |
| `SupportsInsertOrConflict` | No (compile error) | No (compile error) | Yes |
| `SupportsIlike` | Yes | No | No |
| `SupportsNullsOrder` | Yes | No | Yes |
| `SupportsDistinctOn` | Yes | No | No |
| `SupportsRowLock` | Yes | Yes | No (compile error) |
| `SupportsUpdateFrom` | Yes | No | Yes |
| `SupportsSchemaQualifier` | Yes | No | No |
| `SupportsJsonb` | Yes | No | No |
| `SupportsRegex` | Yes | No | No |

Adding another dialect only requires defining a zero-sized marker struct implementing `spatter.Dialect` + the relevant capability traits, dialect DDL helpers, and a `@derive(spatter.<dialect>.Table)` macro — all core query builders (`spatter.select`, `spatter.insert`, `spatter.update`, `spatter.delete`, `Expr`, `Column`, `Table`, `SqlWriter`) are already dialect-generic.

## Development

```sh
blood check
blood lint
blood test
```

## License

MIT
