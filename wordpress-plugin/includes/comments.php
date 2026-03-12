<?php
/**
 * Comments migration — Strangler Fig phases 0 → 3
 *
 * Phase 0  WordPress native — this file does nothing
 * Phase 1  Dual-write: after WP saves a comment, also push it to the microservice
 * Phase 2  Read from microservice: fetch comments from microservice for display,
 *          still dual-writing on submission
 * Phase 3  Microservice only: intercept the form POST before WP processes it,
 *          send directly to the microservice, redirect back — WP DB never touched
 */

if ( ! defined( 'ABSPATH' ) ) exit;

// ---------------------------------------------------------------------------
// PHASE 1 + 2: Dual-write — after WordPress saves a comment, mirror it to the
// microservice so both systems stay in sync during the transition window.
// ---------------------------------------------------------------------------
add_action( 'comment_post', function ( $comment_id, $comment_approved ) {
    $phase = (int) get_option( 'msb_comments_phase', 0 );
    if ( $phase < 1 || $phase >= 3 ) return;   // Phase 3 bypasses WP entirely

    $comment = get_comment( $comment_id );
    if ( ! $comment ) return;

    msb_http_post( MSB_COMMENT_SERVICE_URL . '/comments', [
        'post_id'      => (int) $comment->comment_post_ID,
        'content'      => $comment->comment_content,
        'author_name'  => $comment->comment_author,
        'author_email' => $comment->comment_author_email,
        'parent_id'    => $comment->comment_parent ? (int) $comment->comment_parent : null,
    ] );
}, 10, 2 );

// ---------------------------------------------------------------------------
// PHASE 2: Read from microservice — swap the comment list that WordPress
// would display with data fetched live from the comment microservice.
// ---------------------------------------------------------------------------
add_filter( 'comments_array', function ( $comments, $post_id ) {
    $phase = (int) get_option( 'msb_comments_phase', 0 );
    if ( $phase < 2 ) return $comments;

    $result = msb_http_get( MSB_COMMENT_SERVICE_URL . '/comments?postId=' . $post_id . '&limit=100' );

    if ( is_wp_error( $result ) || $result['code'] !== 200 ) {
        // Graceful fallback: service unavailable → show WordPress comments
        msb_banner( 'Comment microservice unreachable — falling back to WordPress DB', '#d63638' );
        return $comments;
    }

    $items = $result['body']['data'] ?? [];

    msb_banner( sprintf(
        'Comments served by microservice (comment-service:3003) — %d comment%s | Phase %d',
        count( $items ),
        count( $items ) === 1 ? '' : 's',
        $phase
    ) );

    return array_map( 'msb_to_wp_comment', $items );
}, 10, 2 );

// ---------------------------------------------------------------------------
// PHASE 3: Microservice only — intercept the comment form submission before
// WordPress's own wp-comments-post.php processing runs.
// We hook on wp_loaded (fires in wp-comments-post.php after plugins load but
// before comment processing code runs) and exit early.
// ---------------------------------------------------------------------------
add_action( 'wp_loaded', function () {
    $phase = (int) get_option( 'msb_comments_phase', 0 );
    if ( $phase < 3 ) return;

    // Only intercept the wp-comments-post.php endpoint
    if ( empty( $_POST['comment_post_ID'] ) || empty( $_POST['comment'] ) ) return;
    if ( strpos( $_SERVER['REQUEST_URI'] ?? '', 'wp-comments-post.php' ) === false ) return;

    $post_id = (int) $_POST['comment_post_ID'];
    $post    = get_post( $post_id );
    if ( ! $post || $post->post_status !== 'publish' ) {
        wp_die( 'Invalid post.' );
    }

    // Build the comment payload
    $payload = [
        'post_id' => $post_id,
        'content' => sanitize_textarea_field( wp_unslash( $_POST['comment'] ) ),
    ];

    if ( is_user_logged_in() ) {
        $user = wp_get_current_user();
        $payload['author_name']  = $user->display_name;
        $payload['author_email'] = $user->user_email;
    } else {
        if ( empty( $_POST['author'] ) || empty( $_POST['email'] ) ) {
            wp_die( 'Please supply your name and email address.' );
        }
        $payload['author_name']  = sanitize_text_field( wp_unslash( $_POST['author'] ) );
        $payload['author_email'] = sanitize_email( wp_unslash( $_POST['email'] ) );
    }

    if ( ! empty( $_POST['comment_parent'] ) ) {
        $payload['parent_id'] = (int) $_POST['comment_parent'];
    }

    // Send to microservice — WordPress DB is never touched
    $result = msb_http_post( MSB_COMMENT_SERVICE_URL . '/comments', $payload );

    if ( is_wp_error( $result ) ) {
        wp_die( 'Comment service error: ' . esc_html( $result->get_error_message() ) );
    }
    if ( $result['code'] >= 400 ) {
        $error = $result['body']['error'] ?? 'Unknown error';
        wp_die( 'Comment error: ' . esc_html( $error ) );
    }

    // Redirect back to the post (same as WordPress would do)
    $redirect = isset( $_POST['redirect_to'] )
        ? wp_sanitize_redirect( wp_unslash( $_POST['redirect_to'] ) )
        : get_permalink( $post_id ) . '#comments';

    wp_safe_redirect( $redirect );
    exit;
} );

// ---------------------------------------------------------------------------
// Helper: convert a microservice comment object to a WP_Comment
// WordPress's comment template functions expect WP_Comment instances.
// ---------------------------------------------------------------------------
function msb_to_wp_comment( array $c ) {
    $date = isset( $c['created_at'] ) ? date( 'Y-m-d H:i:s', strtotime( $c['created_at'] ) ) : current_time( 'mysql' );

    return new WP_Comment( (object) [
        'comment_ID'           => $c['id'],
        'comment_post_ID'      => $c['post_id'],
        'comment_author'       => $c['author_name'] ?? 'Anonymous',
        'comment_author_email' => $c['author_email'] ?? '',
        'comment_author_url'   => '',
        'comment_author_IP'    => '',
        'comment_date'         => $date,
        'comment_date_gmt'     => $date,
        'comment_content'      => $c['content'],
        'comment_karma'        => 0,
        'comment_approved'     => $c['status'] === 'approved' ? '1' : '0',
        'comment_agent'        => '',
        'comment_type'         => 'comment',
        'comment_parent'       => (string) ( $c['parent_id'] ?? 0 ),
        'user_id'              => (string) ( $c['author_id'] ?? 0 ),
    ] );
}
