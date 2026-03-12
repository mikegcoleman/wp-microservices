<?php
/**
 * Search migration — Strangler Fig phases 0 → 2
 *
 * Phase 0  WordPress native — MySQL LIKE queries, no microservice involvement
 * Phase 1  Dual-index: when a post is saved/deleted, also update the search
 *          microservice index. Searches still served by WordPress.
 * Phase 2  Microservice search: queries answered by the search microservice
 *          using PostgreSQL full-text search with relevance ranking.
 *          WordPress fetches the matching posts by ID and renders them normally.
 */

if ( ! defined( 'ABSPATH' ) ) exit;

// ---------------------------------------------------------------------------
// PHASE 1 + 2: Index posts in the search microservice on save/delete.
// This keeps the external index in sync while WordPress is still the
// primary search engine (Phase 1) or after it hands off (Phase 2).
// ---------------------------------------------------------------------------
add_action( 'save_post', function ( $post_id, WP_Post $post ) {
    $phase = (int) get_option( 'msb_search_phase', 0 );
    if ( $phase < 1 ) return;

    // Ignore auto-saves, revisions, and non-public post types
    if ( wp_is_post_autosave( $post_id ) || wp_is_post_revision( $post_id ) ) return;
    if ( $post->post_type !== 'post' ) return;

    $status       = $post->post_status === 'publish' ? 'published' : $post->post_status;
    $categories   = get_the_category( $post_id );
    $cat_name     = $categories ? $categories[0]->name : '';
    $author       = get_userdata( $post->post_author );
    $author_name  = $author ? $author->display_name : '';

    msb_http_post( MSB_SEARCH_SERVICE_URL . '/search/index', [
        'post_id'       => $post_id,
        'title'         => $post->post_title,
        'content'       => wp_strip_all_tags( $post->post_content ),
        'excerpt'       => $post->post_excerpt ?: wp_trim_words( $post->post_content, 40 ),
        'author_name'   => $author_name,
        'slug'          => $post->post_name,
        'status'        => $status,
        'category_name' => $cat_name,
        'published_at'  => $post->post_date_gmt ? $post->post_date_gmt . 'Z' : null,
    ] );
}, 10, 2 );

add_action( 'delete_post', function ( $post_id ) {
    $phase = (int) get_option( 'msb_search_phase', 0 );
    if ( $phase < 1 ) return;

    msb_http_delete( MSB_SEARCH_SERVICE_URL . '/search/index/' . $post_id );
} );

// ---------------------------------------------------------------------------
// PHASE 2: Microservice search — replace WordPress query results with data
// from the search microservice. We hook into `the_posts` (fires after the
// main query runs) to swap in the microservice-ranked results.
//
// WordPress still handles rendering — we just tell it which post IDs to show
// and in what order, based on full-text relevance from the microservice.
// ---------------------------------------------------------------------------
add_filter( 'the_posts', function ( $posts, WP_Query $query ) {
    $phase = (int) get_option( 'msb_search_phase', 0 );
    if ( $phase < 2 ) return $posts;

    // Only intercept the main search query
    if ( ! $query->is_main_query() || ! $query->is_search() ) return $posts;

    $search_term = $query->get( 's' );
    if ( ! $search_term ) return $posts;

    $page  = max( 1, $query->get( 'paged' ) ?: 1 );
    $limit = max( 1, $query->get( 'posts_per_page' ) ?: get_option( 'posts_per_page', 10 ) );

    $url    = MSB_SEARCH_SERVICE_URL . '/search?q=' . urlencode( $search_term ) . '&page=' . $page . '&limit=' . $limit;
    $result = msb_http_get( $url );

    if ( is_wp_error( $result ) || $result['code'] !== 200 ) {
        msb_banner( 'Search microservice unreachable — falling back to WordPress search', '#d63638' );
        return $posts;   // Graceful fallback
    }

    $hits    = $result['body']['data'] ?? [];
    $total   = $result['body']['meta']['total'] ?? 0;
    $post_ids = array_column( $hits, 'post_id' );

    if ( empty( $post_ids ) ) {
        msb_banner( sprintf( 'Search microservice: 0 results for "%s"', $search_term ) );
        $query->found_posts   = 0;
        $query->max_num_pages = 0;
        return [];
    }

    // Fetch the actual WordPress post objects in relevance order.
    // We create an inner WP_Query that is NOT a search query, so this
    // filter won't recurse.
    $ranked = new WP_Query( [
        'post__in'            => $post_ids,
        'orderby'             => 'post__in',
        'posts_per_page'      => count( $post_ids ),
        'post_type'           => 'post',
        'post_status'         => 'publish',
        'ignore_sticky_posts' => true,
    ] );

    // Update pagination counters so WordPress renders correct page links
    $query->found_posts   = $total;
    $query->max_num_pages = ceil( $total / $limit );

    msb_banner( sprintf(
        'Search powered by microservice (search-service:3005) — %d result%s for "%s" | Phase 2',
        $total,
        $total === 1 ? '' : 's',
        $search_term
    ) );

    return $ranked->posts;
}, 10, 2 );

// ---------------------------------------------------------------------------
// Show a banner on the native WordPress search results page (phase 0/1)
// so the audience can see what "before" looks like.
// ---------------------------------------------------------------------------
add_action( 'template_redirect', function () {
    if ( ! is_search() ) return;

    $phase = (int) get_option( 'msb_search_phase', 0 );
    if ( $phase < 2 ) {
        $label = $phase === 0 ? 'Phase 0 — WordPress MySQL LIKE search' : 'Phase 1 — Dual-index (search still served by WordPress)';
        msb_banner( $label . ' | query: "' . get_search_query() . '"', '#787c82' );
    }
} );
