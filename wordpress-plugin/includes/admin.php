<?php
/**
 * Admin settings page — Microservices Bridge
 *
 * Lets you advance/retreat the migration phase for each feature independently,
 * which is the key demo mechanic for the Strangler Fig talk.
 */

if ( ! defined( 'ABSPATH' ) ) exit;

add_action( 'admin_menu', function () {
    add_options_page(
        'Microservices Bridge',
        'Microservices',
        'manage_options',
        'microservices-bridge',
        'msb_admin_page'
    );
} );

add_action( 'admin_init', function () {
    register_setting( 'msb_settings', 'msb_comments_phase',    [ 'type' => 'integer', 'default' => 0 ] );
    register_setting( 'msb_settings', 'msb_search_phase',      [ 'type' => 'integer', 'default' => 0 ] );
    register_setting( 'msb_settings', 'msb_comment_service_url', [ 'type' => 'string', 'default' => 'http://comment-service:3003' ] );
    register_setting( 'msb_settings', 'msb_search_service_url',  [ 'type' => 'string', 'default' => 'http://search-service:3005' ] );
} );

function msb_admin_page() {
    if ( ! current_user_can( 'manage_options' ) ) return;

    // Handle "Sync all posts" action
    if ( isset( $_POST['msb_sync_posts'] ) && check_admin_referer( 'msb_sync_posts' ) ) {
        $synced = msb_sync_all_posts_to_search();
        echo '<div class="notice notice-success"><p>Synced ' . intval( $synced ) . ' posts to the search microservice.</p></div>';
    }

    // Handle health check
    $health = [];
    if ( isset( $_GET['msb_check_health'] ) ) {
        $health['comments'] = msb_check_service_health( MSB_COMMENT_SERVICE_URL . '/health' );
        $health['search']   = msb_check_service_health( MSB_SEARCH_SERVICE_URL . '/health' );
    }

    $comments_phase = (int) get_option( 'msb_comments_phase', 0 );
    $search_phase   = (int) get_option( 'msb_search_phase',   0 );

    $comment_phases = [
        0 => [ 'label' => 'Phase 0 — WordPress native',          'color' => '#787c82', 'desc' => 'All comments stored in WordPress MySQL DB. No microservice involvement.' ],
        1 => [ 'label' => 'Phase 1 — Dual-write',                 'color' => '#d63638', 'desc' => 'Comments saved to WordPress DB <em>and</em> sent to the microservice. Read from WordPress.' ],
        2 => [ 'label' => 'Phase 2 — Read from microservice',     'color' => '#dba617', 'desc' => 'Comments written to both systems. Display fetched from microservice.' ],
        3 => [ 'label' => 'Phase 3 — Microservice only',          'color' => '#00a32a', 'desc' => 'Comment submissions bypass WordPress DB entirely. WordPress is no longer the system of record.' ],
    ];

    $search_phases = [
        0 => [ 'label' => 'Phase 0 — WordPress native',           'color' => '#787c82', 'desc' => 'WordPress MySQL LIKE search. Full table scans, no relevance ranking.' ],
        1 => [ 'label' => 'Phase 1 — Dual-index',                 'color' => '#d63638', 'desc' => 'Posts indexed in search microservice on save. Search still served by WordPress.' ],
        2 => [ 'label' => 'Phase 2 — Microservice search',        'color' => '#00a32a', 'desc' => 'Search queries answered by the microservice using PostgreSQL full-text search with relevance ranking.' ],
    ];

    ?>
    <div class="wrap">
        <h1>🔬 Microservices Bridge — Strangler Fig Demo</h1>
        <p>Progressively migrate WordPress features to microservices. Advance one phase at a time to simulate a production migration.</p>

        <?php if ( $health ) : ?>
        <div class="notice notice-info">
            <p><strong>Service Health:</strong>
                Comments microservice: <strong><?= $health['comments'] ? '✅ online' : '❌ offline' ?></strong> |
                Search microservice: <strong><?= $health['search'] ? '✅ online' : '❌ offline' ?></strong>
            </p>
        </div>
        <?php endif; ?>

        <p>
            <a href="<?= admin_url( 'options-general.php?page=microservices-bridge&msb_check_health=1' ) ?>" class="button">Check Service Health</a>
        </p>

        <form method="post" action="options.php">
            <?php settings_fields( 'msb_settings' ); ?>

            <!-- ── COMMENTS ─────────────────────────────────────────── -->
            <h2>💬 Comments Migration</h2>
            <table class="form-table">
                <tr>
                    <th>Migration Phase</th>
                    <td>
                        <?php foreach ( $comment_phases as $phase => $info ) : ?>
                        <label style="display:block;margin-bottom:8px;">
                            <input type="radio" name="msb_comments_phase" value="<?= $phase ?>"
                                <?= checked( $comments_phase, $phase, false ) ?>>
                            <span style="color:<?= $info['color'] ?>;font-weight:600;"><?= $info['label'] ?></span>
                            <br><span style="margin-left:20px;color:#666;font-size:13px;"><?= $info['desc'] ?></span>
                        </label>
                        <?php endforeach; ?>
                    </td>
                </tr>
                <tr>
                    <th>Comment Service URL</th>
                    <td>
                        <input type="text" name="msb_comment_service_url"
                               value="<?= esc_attr( get_option( 'msb_comment_service_url', 'http://comment-service:3003' ) ) ?>"
                               class="regular-text">
                        <p class="description">Internal Docker URL. Use <code>http://comment-service:3003</code> when running in Docker Compose.</p>
                    </td>
                </tr>
            </table>

            <!-- ── SEARCH ────────────────────────────────────────────── -->
            <h2>🔍 Search Migration</h2>
            <table class="form-table">
                <tr>
                    <th>Migration Phase</th>
                    <td>
                        <?php foreach ( $search_phases as $phase => $info ) : ?>
                        <label style="display:block;margin-bottom:8px;">
                            <input type="radio" name="msb_search_phase" value="<?= $phase ?>"
                                <?= checked( $search_phase, $phase, false ) ?>>
                            <span style="color:<?= $info['color'] ?>;font-weight:600;"><?= $info['label'] ?></span>
                            <br><span style="margin-left:20px;color:#666;font-size:13px;"><?= $info['desc'] ?></span>
                        </label>
                        <?php endforeach; ?>
                    </td>
                </tr>
                <tr>
                    <th>Search Service URL</th>
                    <td>
                        <input type="text" name="msb_search_service_url"
                               value="<?= esc_attr( get_option( 'msb_search_service_url', 'http://search-service:3005' ) ) ?>"
                               class="regular-text">
                    </td>
                </tr>
            </table>

            <?php submit_button( 'Save Phase Settings' ); ?>
        </form>

        <!-- ── SEARCH SYNC ───────────────────────────────────────────── -->
        <hr>
        <h2>📦 Sync Existing Posts to Search Index</h2>
        <p>When you advance to Search Phase 1, existing posts won't be in the search index yet.
           Click below to push all published WordPress posts to the search microservice now.</p>
        <form method="post">
            <?php wp_nonce_field( 'msb_sync_posts' ); ?>
            <input type="hidden" name="msb_sync_posts" value="1">
            <?php submit_button( 'Sync All Posts to Search Microservice', 'secondary' ); ?>
        </form>

        <!-- ── ARCHITECTURE DIAGRAM ─────────────────────────────────── -->
        <hr>
        <h2>📐 Current Architecture</h2>
        <pre style="background:#1d2327;color:#f0f0f1;padding:20px;border-radius:4px;font-size:13px;line-height:1.6;">
WordPress (monolith — port 8080)
  │
  ├─ Posts ──────────────────── MySQL (wordpress-db)          [WordPress owns]
  ├─ Users/Auth ─────────────── MySQL (wordpress-db)          [WordPress owns]
  ├─ Media ──────────────────── Filesystem / wp-content       [WordPress owns]
  │
  ├─ Comments ───────────────── <?= str_pad( $comment_phases[ $comments_phase ]['label'], 35 ) ?> ← you are here
  └─ Search ─────────────────── <?= str_pad( $search_phases[ $search_phase ]['label'],   35 ) ?> ← you are here

Microservices stack (port 80):
  ├─ comment-service:3003  ──── PostgreSQL (comment-db)
  └─ search-service:3005   ──── PostgreSQL (search-db, full-text index)
        </pre>
    </div>
    <?php
}

// ---------------------------------------------------------------------------
// Helper: check if a service is reachable
// ---------------------------------------------------------------------------
function msb_check_service_health( $url ) {
    $response = wp_remote_get( $url, [ 'timeout' => 3 ] );
    if ( is_wp_error( $response ) ) return false;
    return wp_remote_retrieve_response_code( $response ) === 200;
}

// ---------------------------------------------------------------------------
// Helper: sync all published WP posts to the search microservice
// ---------------------------------------------------------------------------
function msb_sync_all_posts_to_search() {
    $posts = get_posts( [
        'post_status'    => 'publish',
        'posts_per_page' => -1,
        'post_type'      => 'post',
    ] );

    $count = 0;
    foreach ( $posts as $post ) {
        $categories = get_the_category( $post->ID );
        $cat_name   = $categories ? $categories[0]->name : '';
        $author     = get_userdata( $post->post_author );

        $result = msb_http_post( MSB_SEARCH_SERVICE_URL . '/search/index', [
            'post_id'      => $post->ID,
            'title'        => $post->post_title,
            'content'      => wp_strip_all_tags( $post->post_content ),
            'excerpt'      => $post->post_excerpt ?: wp_trim_words( $post->post_content, 40 ),
            'author_name'  => $author ? $author->display_name : '',
            'slug'         => $post->post_name,
            'status'       => 'published',
            'category_name' => $cat_name,
            'published_at' => $post->post_date_gmt ? $post->post_date_gmt . 'Z' : null,
        ] );

        if ( ! is_wp_error( $result ) && $result['code'] === 200 ) {
            $count++;
        }
    }

    return $count;
}
