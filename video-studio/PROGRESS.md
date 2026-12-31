# System Design Video Production Tracker

Production tracker for the **System Design** course video series (`courses/system-design/data/curriculum.js`).

## Workflow Rules

1. **Work one module at a time** — follow the strict per-module lifecycle in order:
   - **CHECK** — Inspect the module's curriculum units and legacy content file (`courses/system-design/data/content/mXX-*.js`).
   - **PLAN** — Propose the module's visual design, pacing, and narrative plan, then **wait for approval** before writing video code.
   - **BUILD** — Implement the module video in **Remotion** at **1920x1080, 30fps**.
   - **VERIFY** — Review rendered frames, animations, timing, audio/caption sync, and technical accuracy.
   - **STOP** — Update statuses in this tracker and **wait for `"next"`** before starting the next module.
2. **Bespoke per module (no auto-generators)** — Do **not** build an auto-generator, batch script, or single text-to-slides template. Every video must be designed and coded specifically for its module's concepts and diagrams (sharing colors, fonts, and small reusable components is fine).
3. **Keep rendered video files out of git** — Never commit rendered binaries (`*.mp4`, `*.mov`, `*.webm`, `*.mkv`) or render outputs (`video-studio/out/`). These paths are excluded by the root `.gitignore`.

## Progress Summary

- **Tracks:** 6 (Tracks 1–6)
- **Modules:** 18 (Modules 1.1–6.4) — **0 / 18 completed**
- **Topics:** 201 (166 `lesson`, 30 `design`, 5 `case`) — **0 / 201 completed**

## Module Overview

| Module | Track | Title | Legacy Content File | Topics | Status |
| --- | --- | --- | --- | ---: | --- |
| 1.1 | Track 1 | Foundations & System Invariants | `m01-foundations.js` | 13 | Not started |
| 2.1 | Track 2 | Relational Modeling & Query Execution | `m03-data-modeling-sql.js` | 13 | Not started |
| 2.2 | Track 2 | NoSQL Architectures, Partitioning & IDs | `m04-nosql-partitioning.js` | 14 | Not started |
| 2.3 | Track 2 | Storage Engine Internals & Blob Systems | `m07-storage-engines.js` | 20 | Not started |
| 3.1 | Track 3 | Network Protocols & Service Communication | `m02-apis-protocols.js` | 13 | Not started |
| 3.2 | Track 3 | Distributed Coordination, Consensus & Leases | `m06-distributed-coord.js` | 13 | Not started |
| 4.1 | Track 4 | Caching Strategies & In-Memory State | `m05-caching.js` | 7 | Not started |
| 4.2 | Track 4 | Asynchronous Workflows & Partitioned Logs | `m08-async-streams.js` | 10 | Not started |
| 4.3 | Track 4 | Probabilistic Sketches & Stream Analytics | `m10-analytics-sketches.js` | 13 | Not started |
| 4.4 | Track 4 | Real-Time Messaging & Feed Architectures | `m11-realtime-social.js` | 10 | Not started |
| 5.1 | Track 5 | Production Reliability, SLOs & Resilience | `m14-reliability-ops.js` | 13 | Not started |
| 5.2 | Track 5 | Media Processing & CDN Distribution | `m13-media-cdn.js` | 11 | Not started |
| 5.3 | Track 5 | Geospatial Indexing & Proximity Search | `m12-geo-matching.js` | 8 | Not started |
| 5.4 | Track 5 | Information Retrieval & Search Engines | `m09-search-retrieval.js` | 17 | Not started |
| 6.1 | Track 6 | Infrastructure & Core Service Designs | `m15-service-designs.js` | 7 | Not started |
| 6.2 | Track 6 | Interactive Product System Designs | `m16-product-designs.js` | 8 | Not started |
| 6.3 | Track 6 | High-Scale Media & Operations Designs | `m17-media-ops-designs.js` | 6 | Not started |
| 6.4 | Track 6 | Real-World Architecture Evolution & Incidents | `m18-case-studies.js` | 5 | Not started |

## Track 1: Architectural Foundations & Workload Modeling

> Requirements clarification, system invariants, capacity estimation, concurrency models, and service boundaries.

### Module 1.1 — Foundations & System Invariants

- **Module ID:** `learning-foundations`
- **Legacy Content File:** `courses/system-design/data/content/m01-foundations.js` (`m01-foundations.js`)
- **Topics:** 13
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 1 | Requirements clarification | `requirements-clarification` | `lesson` | Not started |
| 2 | Logical system design | `logical-system-design` | `lesson` | Not started |
| 3 | Non-functional requirements | `non-functional-requirements` | `lesson` | Not started |
| 4 | System design tradeoffs | `system-design-tradeoffs` | `lesson` | Not started |
| 5 | Availability, durability, consistency, cost | `availability-durability-consistency-cost` | `lesson` | Not started |
| 6 | Back-of-the-envelope capacity planning | `back-of-the-envelope-capacity-planning` | `lesson` | Not started |
| 7 | How a server handles many requests | `concurrency-vs-parallelism` | `lesson` | Not started |
| 8 | Horizontal vs vertical scaling | `horizontal-vs-vertical-scaling` | `lesson` | Not started |
| 9 | Monolith vs microservices | `monolith-vs-microservices` | `lesson` | Not started |
| 10 | Repository pattern | `repository-pattern` | `lesson` | Not started |
| 11 | Extensible data modeling | `extensible-data-modeling` | `lesson` | Not started |
| 12 | Cost-aware architecture | `cost-aware-architecture` | `lesson` | Not started |
| 13 | When not to add infrastructure | `when-not-to-add-infrastructure` | `lesson` | Not started |

## Track 2: Data Architecture, Storage Engines & State Persistence

> Relational data modeling, query optimization, storage internals (B-trees, LSM-trees, Bitcask), and partitioning strategies.

### Module 2.1 — Relational Modeling & Query Execution

- **Module ID:** `learning-data-sql`
- **Legacy Content File:** `courses/system-design/data/content/m03-data-modeling-sql.js` (`m03-data-modeling-sql.js`)
- **Topics:** 13
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 14 | Relational database design | `relational-database-design` | `lesson` | Not started |
| 15 | Design: a key-value store on SQL | `sql-backed-key-value-store` | `design` | Not started |
| 16 | Database indexing | `database-indexing` | `lesson` | Not started |
| 17 | B-tree | `b-tree` | `lesson` | Not started |
| 18 | Query planning | `query-planning` | `lesson` | Not started |
| 19 | Database locking and isolation | `database-locking-and-isolation` | `lesson` | Not started |
| 20 | MVCC | `mvcc` | `lesson` | Not started |
| 21 | Database WAL and recovery | `database-wal-and-recovery` | `lesson` | Not started |
| 22 | Database ticket servers | `database-ticket-servers` | `lesson` | Not started |
| 23 | Relational database scaling | `relational-database-scaling` | `lesson` | Not started |
| 24 | Online indexing | `online-indexing` | `lesson` | Not started |
| 25 | Schema evolution | `schema-evolution` | `lesson` | Not started |
| 26 | Soft delete | `soft-delete` | `lesson` | Not started |

### Module 2.2 — NoSQL Architectures, Partitioning & IDs

- **Module ID:** `learning-nosql-partitioning`
- **Legacy Content File:** `courses/system-design/data/content/m04-nosql-partitioning.js` (`m04-nosql-partitioning.js`)
- **Topics:** 14
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 27 | NoSQL decision boundaries | `nosql-decision-boundaries` | `lesson` | Not started |
| 28 | Document vs key-value stores | `document-vs-key-value-stores` | `lesson` | Not started |
| 29 | Columnar vs wide-column stores | `columnar-vs-wide-column-stores` | `lesson` | Not started |
| 30 | Graph database decision boundary | `graph-database-decision-boundary` | `lesson` | Not started |
| 31 | Sharding and partitioning | `sharding-and-partitioning` | `lesson` | Not started |
| 32 | Hot partitions | `hot-partitions` | `lesson` | Not started |
| 33 | Consistent hashing | `consistent-hashing` | `lesson` | Not started |
| 34 | Distributed ID generation | `distributed-id-generation` | `lesson` | Not started |
| 35 | UUID, ObjectId, and Snowflake | `uuid-objectid-and-snowflake` | `lesson` | Not started |
| 36 | Snowflake ID design | `snowflake-id-design` | `lesson` | Not started |
| 37 | Clock skew and ID ordering | `clock-skew-and-id-ordering` | `lesson` | Not started |
| 38 | Keyset pagination | `keyset-pagination` | `lesson` | Not started |
| 39 | Bloom filters | `bloom-filters` | `lesson` | Not started |
| 40 | Hot and cold storage, archival | `hot-cold-storage-archival` | `lesson` | Not started |

### Module 2.3 — Storage Engine Internals & Blob Systems

- **Module ID:** `learning-storage-engines`
- **Legacy Content File:** `courses/system-design/data/content/m07-storage-engines.js` (`m07-storage-engines.js`)
- **Topics:** 20
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 41 | Storage engine design constraints | `storage-engine-design-constraints` | `lesson` | Not started |
| 42 | Storage engine tradeoffs | `storage-engine-tradeoffs` | `lesson` | Not started |
| 43 | A file-backed dictionary | `file-backed-dictionary-storage-engine` | `lesson` | Not started |
| 44 | Custom binary file format | `custom-binary-file-format` | `lesson` | Not started |
| 45 | Byte-range indexed object storage | `byte-range-indexed-object-storage` | `lesson` | Not started |
| 46 | Immutable versioned data files | `immutable-versioned-data-files` | `lesson` | Not started |
| 47 | Log-structured storage | `log-structured-storage` | `lesson` | Not started |
| 48 | Bitcask storage engine | `bitcask-storage-engine` | `lesson` | Not started |
| 49 | LSM-tree storage engine | `lsm-tree-storage-engine` | `lesson` | Not started |
| 50 | Memtable, WAL, and SSTable | `memtable-wal-and-sstable` | `lesson` | Not started |
| 51 | LSM read path: Bloom filters and sparse index | `lsm-read-path-bloom-and-sparse-index` | `lesson` | Not started |
| 52 | Compaction and amplification | `compaction-and-amplification` | `lesson` | Not started |
| 53 | Object storage vs database | `object-storage-vs-database` | `lesson` | Not started |
| 54 | S3 object storage architecture | `s3-object-storage-architecture` | `lesson` | Not started |
| 55 | Range partitioning vs consistent hashing for storage | `range-partitioning-vs-consistent-hashing-storage` | `lesson` | Not started |
| 56 | Partition manager and map table | `partition-manager-and-map-table` | `lesson` | Not started |
| 57 | Metadata database for object storage | `metadata-db-for-object-storage` | `lesson` | Not started |
| 58 | Append-only stream layer | `append-only-object-storage-stream-layer` | `lesson` | Not started |
| 59 | Durability and replication | `object-storage-durability-and-replication` | `lesson` | Not started |
| 60 | End-to-end checksums | `end-to-end-checksums` | `lesson` | Not started |

## Track 3: Distributed Systems, Consensus & Coordination

> Network realities, physical and logical time, replication topologies, Raft consensus, leases, and gossip protocols.

### Module 3.1 — Network Protocols & Service Communication

- **Module ID:** `learning-apis-services`
- **Legacy Content File:** `courses/system-design/data/content/m02-apis-protocols.js` (`m02-apis-protocols.js`)
- **Topics:** 13
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 61 | API design contracts | `api-design-contracts` | `lesson` | Not started |
| 62 | Service-to-service communication | `service-to-service-communication` | `lesson` | Not started |
| 63 | HTTP, REST, and gRPC | `http-rest-grpc` | `lesson` | Not started |
| 64 | TCP vs UDP | `tcp-vs-udp` | `lesson` | Not started |
| 65 | API gateway vs load balancer | `api-gateway-vs-load-balancer` | `lesson` | Not started |
| 66 | Load balancers | `load-balancers` | `lesson` | Not started |
| 67 | Consistent-hashing load balancing | `consistent-hashing-load-balancing` | `lesson` | Not started |
| 68 | Event contracts | `event-contracts` | `lesson` | Not started |
| 69 | Retries, timeouts, and idempotency | `retries-timeouts-idempotency` | `lesson` | Not started |
| 70 | Batching | `batching` | `lesson` | Not started |
| 71 | Backpressure | `backpressure` | `lesson` | Not started |
| 72 | Tail latency | `tail-latency` | `lesson` | Not started |
| 73 | Load shedding | `load-shedding` | `lesson` | Not started |

### Module 3.2 — Distributed Coordination, Consensus & Leases

- **Module ID:** `learning-distributed-coordination`
- **Legacy Content File:** `courses/system-design/data/content/m06-distributed-coord.js` (`m06-distributed-coord.js`)
- **Topics:** 13
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 74 | Distributed systems foundations | `distributed-systems-foundations` | `lesson` | Not started |
| 75 | Consistency models | `consistency-models` | `lesson` | Not started |
| 76 | Replication | `replication` | `lesson` | Not started |
| 77 | CAP and PACELC | `cap-and-pacelc` | `lesson` | Not started |
| 78 | Clocks and ordering | `clocks-and-ordering` | `lesson` | Not started |
| 79 | Consensus | `consensus` | `lesson` | Not started |
| 80 | Leader election | `leader-election` | `lesson` | Not started |
| 81 | Distributed locks and leases | `distributed-locks-and-leases` | `lesson` | Not started |
| 82 | Redis Redlock and fencing tokens | `redis-redlock-and-fencing-tokens` | `lesson` | Not started |
| 83 | Circuit breakers and timeouts | `circuit-breakers-and-timeouts` | `lesson` | Not started |
| 84 | Gossip protocol | `gossip-protocol` | `lesson` | Not started |
| 85 | Metadata service and node discovery | `metadata-service-and-node-discovery` | `lesson` | Not started |
| 86 | Distributed hash tables | `distributed-hash-tables` | `lesson` | Not started |

## Track 4: Asynchronous Execution, Queues & Real-Time Processing

> Task queues, event-driven backbones, partitioned logs, probabilistic sketches, caching tiers, and real-time feeds.

### Module 4.1 — Caching Strategies & In-Memory State

- **Module ID:** `learning-caching-fast-reads`
- **Legacy Content File:** `courses/system-design/data/content/m05-caching.js` (`m05-caching.js`)
- **Topics:** 7
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 87 | Caching layers | `caching-layers` | `lesson` | Not started |
| 88 | Edge caching and page load times | `edge-caching-and-page-load-times` | `lesson` | Not started |
| 89 | Distributed cache design | `distributed-cache-design` | `lesson` | Not started |
| 90 | Cache eviction policies | `cache-eviction-policies` | `lesson` | Not started |
| 91 | TTL expiration and cache reapers | `ttl-expiration-and-cache-reapers` | `lesson` | Not started |
| 92 | Cache concurrency control | `cache-concurrency-control` | `lesson` | Not started |
| 93 | Cache availability and database fallback | `cache-availability-and-database-fallback` | `lesson` | Not started |

### Module 4.2 — Asynchronous Workflows & Partitioned Logs

- **Module ID:** `learning-async-streams`
- **Legacy Content File:** `courses/system-design/data/content/m08-async-streams.js` (`m08-async-streams.js`)
- **Topics:** 10
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 94 | Delegation and async work | `delegation-and-async-work` | `lesson` | Not started |
| 95 | Task queue vs event stream | `task-queue-vs-event-stream` | `lesson` | Not started |
| 96 | Event bus for product events | `event-bus-for-product-events` | `lesson` | Not started |
| 97 | Queue lag | `queue-lag` | `lesson` | Not started |
| 98 | Distributed task scheduler | `distributed-task-scheduler` | `lesson` | Not started |
| 99 | Postgres SKIP LOCKED work queue | `postgres-skip-locked-work-queue` | `lesson` | Not started |
| 100 | DAG workflow orchestration | `dag-workflow-orchestration` | `lesson` | Not started |
| 101 | Rule engine and trigger framework | `rule-engine-trigger-framework` | `lesson` | Not started |
| 102 | Fanout patterns | `fanout-patterns` | `lesson` | Not started |
| 103 | Flash sale inventory locking | `flash-sale-inventory-locking` | `lesson` | Not started |

### Module 4.3 — Probabilistic Sketches & Stream Analytics

- **Module ID:** `learning-analytics-sketches`
- **Legacy Content File:** `courses/system-design/data/content/m10-analytics-sketches.js` (`m10-analytics-sketches.js`)
- **Topics:** 13
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 104 | Counting at scale | `counting-at-scale` | `lesson` | Not started |
| 105 | View counting at scale | `view-counting-at-scale` | `lesson` | Not started |
| 106 | Impression counting | `impression-counting-system-design` | `lesson` | Not started |
| 107 | HyperLogLog cardinality estimation | `hyperloglog-cardinality-estimation` | `lesson` | Not started |
| 108 | Mergeable sketches for analytics | `mergeable-sketches-for-analytics` | `lesson` | Not started |
| 109 | Bucketed time-window aggregation | `bucketed-time-window-aggregation` | `lesson` | Not started |
| 110 | Raw events vs derived analytics | `raw-events-vs-derived-analytics` | `lesson` | Not started |
| 111 | Count-min sketch | `count-min-sketch` | `lesson` | Not started |
| 112 | Top-k heavy hitters | `top-k-heavy-hitters` | `lesson` | Not started |
| 113 | Reservoir sampling | `reservoir-sampling` | `lesson` | Not started |
| 114 | t-digest quantile sketch | `tdigest-quantile-sketch` | `lesson` | Not started |
| 115 | Streaming percentile analytics | `streaming-percentile-analytics` | `lesson` | Not started |
| 116 | Design: live reactions at high throughput | `live-reactions-high-throughput-design` | `design` | Not started |

### Module 4.4 — Real-Time Messaging & Feed Architectures

- **Module ID:** `learning-realtime-social`
- **Legacy Content File:** `courses/system-design/data/content/m11-realtime-social.js` (`m11-realtime-social.js`)
- **Topics:** 10
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 117 | Realtime database and WebSocket scaling | `realtime-database-and-websocket-scaling` | `lesson` | Not started |
| 118 | WebSockets vs SSE vs long polling | `websockets-vs-sse-vs-long-polling` | `lesson` | Not started |
| 119 | Social network database modeling | `social-network-database-modeling` | `lesson` | Not started |
| 120 | Social graph: follows and FlockDB | `social-graph-follows-and-flockdb` | `lesson` | Not started |
| 121 | Feed generation: push, pull, hybrid | `feed-generation-push-pull-hybrid` | `lesson` | Not started |
| 122 | Design: a newly-unread indicator | `newly-unread-indicator` | `design` | Not started |
| 123 | Hashtag extraction and tag store | `hashtag-extraction-and-tag-store` | `lesson` | Not started |
| 124 | Reaction modeling | `reaction-modeling` | `lesson` | Not started |
| 125 | Design: photo tagging coordinates | `photo-tagging-coordinate-model` | `design` | Not started |
| 126 | Design: live commentary | `live-commentary-system-design` | `design` | Not started |

## Track 5: Production Operations, Resilience & System Hardening

> Graceful degradation, circuit breakers, SLO-based observability, zero-downtime migrations, disaster recovery, and multi-tenant isolation.

### Module 5.1 — Production Reliability, SLOs & Resilience

- **Module ID:** `learning-reliability-ops`
- **Legacy Content File:** `courses/system-design/data/content/m14-reliability-ops.js` (`m14-reliability-ops.js`)
- **Topics:** 13
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 127 | Observability for distributed systems | `observability-for-distributed-systems` | `lesson` | Not started |
| 128 | SLOs and error budgets | `slos-and-error-budgets` | `lesson` | Not started |
| 129 | Incident response | `incident-response` | `lesson` | Not started |
| 130 | Deployment and migration safety | `deployment-and-migration-safety` | `lesson` | Not started |
| 131 | Database migration safety | `database-migration-safety` | `lesson` | Not started |
| 132 | Parallel monolith read drain | `parallel-monolith-read-drain` | `lesson` | Not started |
| 133 | Backups and restore | `database-backups-and-restore` | `lesson` | Not started |
| 134 | Disaster recovery | `disaster-recovery` | `lesson` | Not started |
| 135 | Data retention, deletion, and privacy | `data-retention-and-deletion` | `lesson` | Not started |
| 136 | Security and abuse prevention | `security-and-abuse-prevention` | `lesson` | Not started |
| 137 | Rate limiter placement and keys | `rate-limiter-placement-and-keys` | `lesson` | Not started |
| 138 | Sliding window rate limiter | `sliding-window-rate-limiter` | `lesson` | Not started |
| 139 | Multi-tenant design | `multi-tenant-design` | `lesson` | Not started |

### Module 5.2 — Media Processing & CDN Distribution

- **Module ID:** `learning-media-files`
- **Legacy Content File:** `courses/system-design/data/content/m13-media-cdn.js` (`m13-media-cdn.js`)
- **Topics:** 11
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 140 | Direct-to-object-storage upload | `direct-to-object-storage-upload` | `lesson` | Not started |
| 141 | Image CDN and resizing | `image-cdn-and-resizing` | `lesson` | Not started |
| 142 | An avatar service | `gravatar-style-avatar-service` | `lesson` | Not started |
| 143 | Video upload: signed URLs and multipart | `video-upload-signed-url-multipart` | `lesson` | Not started |
| 144 | Video transcoding pipeline | `video-transcoding-pipeline` | `lesson` | Not started |
| 145 | Adaptive bitrate and the CDN decider | `adaptive-bitrate-and-cdn-decider` | `lesson` | Not started |
| 146 | Signed URLs, DRM, and video security | `signed-urls-drm-and-video-security` | `lesson` | Not started |
| 147 | Live streaming, WebRTC, and latency | `live-streaming-webrtc-and-latency` | `lesson` | Not started |
| 148 | Remote file sync design | `remote-file-sync-design` | `lesson` | Not started |
| 149 | Fixed-block chunking and content addressing | `fixed-block-chunking-and-content-addressing` | `lesson` | Not started |
| 150 | Blocklist versioned file metadata | `blocklist-versioned-file-metadata` | `lesson` | Not started |

### Module 5.3 — Geospatial Indexing & Proximity Search

- **Module ID:** `learning-geo-matching`
- **Legacy Content File:** `courses/system-design/data/content/m12-geo-matching.js` (`m12-geo-matching.js`)
- **Topics:** 8
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 151 | Nearby geospatial search | `nearby-geospatial-search-system-design` | `lesson` | Not started |
| 152 | Geohash prefix spatial index | `geohash-prefix-spatial-index` | `lesson` | Not started |
| 153 | Grid systems: H3, S2, geohash | `geospatial-grid-systems-h3-s2-geohash` | `lesson` | Not started |
| 154 | Redis GEO hot path | `redis-geo-spatial-hot-path` | `lesson` | Not started |
| 155 | Geofencing: point in polygon | `geofencing-point-in-polygon` | `lesson` | Not started |
| 156 | Ray casting point in polygon | `ray-casting-point-in-polygon` | `lesson` | Not started |
| 157 | Seen filtering: Bloom vs exact sets | `seen-filtering-bloom-vs-exact-sets` | `lesson` | Not started |
| 158 | Matching and recommendation algorithms | `matching-and-recommendation-algorithms` | `lesson` | Not started |

### Module 5.4 — Information Retrieval & Search Engines

- **Module ID:** `learning-search-retrieval`
- **Legacy Content File:** `courses/system-design/data/content/m09-search-retrieval.js` (`m09-search-retrieval.js`)
- **Topics:** 17
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 159 | Information retrieval system design | `information-retrieval-system-design` | `lesson` | Not started |
| 160 | Inverted index and posting lists | `inverted-index-and-posting-lists` | `lesson` | Not started |
| 161 | Boolean and tiered search | `boolean-tiered-search` | `lesson` | Not started |
| 162 | TF-IDF relevance scoring | `tf-idf-relevance-scoring` | `lesson` | Not started |
| 163 | BM25 production ranking | `bm25-production-ranking` | `lesson` | Not started |
| 164 | Stop words and champion lists | `stop-words-and-champion-lists` | `lesson` | Not started |
| 165 | Query understanding pipeline | `query-understanding-pipeline` | `lesson` | Not started |
| 166 | Search feedback and relevance signals | `search-feedback-and-relevance-signals` | `lesson` | Not started |
| 167 | Search evaluation metrics | `search-evaluation-metrics` | `lesson` | Not started |
| 168 | Search index synchronization | `search-index-synchronization` | `lesson` | Not started |
| 169 | Search index sharding | `search-index-sharding` | `lesson` | Not started |
| 170 | Crawler and indexing pipeline | `crawler-and-indexing-pipeline` | `lesson` | Not started |
| 171 | Vector search and hybrid retrieval | `vector-search-and-hybrid-retrieval` | `lesson` | Not started |
| 172 | Design: autocomplete | `autocomplete-system-design` | `design` | Not started |
| 173 | Design: did-you-mean and spell correction | `did-you-mean-and-spell-correction` | `design` | Not started |
| 174 | Design: related searches | `related-searches` | `design` | Not started |
| 175 | Design: recent searches | `recent-searches-system-design` | `design` | Not started |

## Track 6: Systems Design Labs & Architectural Evolution

> End-to-end synthesis across core service designs, product architectures, and historical corporate architecture postmortems.

### Module 6.1 — Infrastructure & Core Service Designs

- **Module ID:** `design-services`
- **Legacy Content File:** `courses/system-design/data/content/m15-service-designs.js` (`m15-service-designs.js`)
- **Topics:** 7
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 176 | Design: a URL shortener, one machine | `url-shortener-system-design` | `design` | Not started |
| 177 | Design: rate limiting and abuse prevention | `rate-limiting-and-abuse-prevention-case-study` | `design` | Not started |
| 178 | Design: a URL shortener at scale | `url-shortener-at-scale` | `design` | Not started |
| 179 | Design: a product listing | `ecommerce-product-listing-system-design` | `design` | Not started |
| 180 | Design: a collaborative editor | `collaborative-editing-system-design` | `design` | Not started |
| 181 | Design: an object store (S3) | `object-store-system-design` | `design` | Not started |
| 182 | Design: a Kafka-style log | `partitioned-log-system-design` | `design` | Not started |

### Module 6.2 — Interactive Product System Designs

- **Module ID:** `design-products`
- **Legacy Content File:** `courses/system-design/data/content/m16-product-designs.js` (`m16-product-designs.js`)
- **Topics:** 8
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 183 | Design: a notification system | `notification-system-design` | `design` | Not started |
| 184 | Design: a ticket booking system | `ticket-booking-system-design` | `design` | Not started |
| 185 | Design: a payment system | `payment-system-design` | `design` | Not started |
| 186 | Design: a search service | `search-engine-system-design` | `design` | Not started |
| 187 | Design: a recommendation system | `recommendation-system-design` | `design` | Not started |
| 188 | Design: chat and messaging | `chat-and-messaging-system-design` | `design` | Not started |
| 189 | Design: a social feed | `social-feed-system-design-case-study` | `design` | Not started |
| 190 | Design: nearby search | `geospatial-nearby-search-case-study` | `design` | Not started |

### Module 6.3 — High-Scale Media & Operations Designs

- **Module ID:** `design-operations`
- **Legacy Content File:** `courses/system-design/data/content/m17-media-ops-designs.js` (`m17-media-ops-designs.js`)
- **Topics:** 6
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 191 | Design: ride matching | `ride-matching-system-design` | `design` | Not started |
| 192 | Design: a video platform | `video-platform-system-design` | `design` | Not started |
| 193 | Design: a file sync service | `file-sync-system-design` | `design` | Not started |
| 194 | Design: observability and SLOs | `observability-slo-case-study` | `design` | Not started |
| 195 | Design: a database migration | `zero-downtime-database-migration-case-study` | `design` | Not started |
| 196 | Design: a photo-sharing interview | `interview-design-instagram` | `design` | Not started |

### Module 6.4 — Real-World Architecture Evolution & Incidents

- **Module ID:** `company-cases`
- **Legacy Content File:** `courses/system-design/data/content/m18-case-studies.js` (`m18-case-studies.js`)
- **Topics:** 5
- **Module Status:** Not started

| # | Title | Slug | Kind | Status |
| ---: | --- | --- | --- | --- |
| 197 | Case: Instagram's first architecture | `case-instagram-early-architecture` | `case` | Not started |
| 198 | Case: Stripe's idempotency keys | `case-stripe-idempotency-keys` | `case` | Not started |
| 199 | Case: how Discord stores trillions of messages | `case-discord-message-storage` | `case` | Not started |
| 200 | Case: Amazon Dynamo, the paper | `case-amazon-dynamo` | `case` | Not started |
| 201 | Case: GitLab’s database incident | `case-gitlab-database-incident` | `case` | Not started |
