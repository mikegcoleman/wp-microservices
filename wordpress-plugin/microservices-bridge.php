<?php
/**
 * Plugin Name:  Microservices Bridge
 * Description:  Demonstrates the Strangler Fig pattern — progressively migrates
 *               WordPress features to dedicated microservices without downtime.
 *               Configure migration phases under Settings → Microservices.
 * Version:      1.0.0
 */

if ( ! defined( 'ABSPATH' ) ) exit;

// ---------------------------------------------------------------------------
// Service URLs — read from Docker env vars set in docker-compose.demo.yml,
// falling back to the stored WP option so you can override in the admin UI.
// ---------------------------------------------------------------------------
define( 'MSB_COMMENT_SERVICE_URL', rtrim(
    getenv( 'COMMENT_SERVICE_URL' ) ?: get_option( 'msb_comment_service_url', 'http://comment-service:3003' ),
    '/'
) );

define( 'MSB_SEARCH_SERVICE_URL', rtrim(
    getenv( 'SEARCH_SERVICE_URL' ) ?: get_option( 'msb_search_service_url', 'http://search-service:3005' ),
    '/'
) );

require_once __DIR__ . '/includes/admin.php';
require_once __DIR__ . '/includes/comments.php';
require_once __DIR__ . '/includes/search.php';

// ---------------------------------------------------------------------------
// Shared HTTP helpers (thin wrappers around WP HTTP API)
// ---------------------------------------------------------------------------

/**
 * POST JSON to a microservice.
 *
 * @param string $url
 * @param array  $data
 * @param string $jwt   Optional Bearer token
 * @return array|WP_Error  { code, body }
 */
function msb_http_post( $url, $data, $jwt = '' ) {
    $headers = [ 'Content-Type' => 'application/json' ];
    if ( $jwt ) $headers['Authorization'] = 'Bearer ' . $jwt;

    $response = wp_remote_post( $url, [
        'headers' => $headers,
        'body'    => wp_json_encode( $data ),
        'timeout' => 10,
    ] );

    if ( is_wp_error( $response ) ) return $response;

    return [
        'code' => wp_remote_retrieve_response_code( $response ),
        'body' => json_decode( wp_remote_retrieve_body( $response ), true ),
    ];
}

/**
 * GET from a microservice.
 *
 * @param string $url
 * @return array|WP_Error  { code, body }
 */
function msb_http_get( $url ) {
    $response = wp_remote_get( $url, [ 'timeout' => 10 ] );
    if ( is_wp_error( $response ) ) return $response;

    return [
        'code' => wp_remote_retrieve_response_code( $response ),
        'body' => json_decode( wp_remote_retrieve_body( $response ), true ),
    ];
}

/**
 * DELETE request to a microservice.
 */
function msb_http_delete( $url ) {
    $response = wp_remote_request( $url, [
        'method'  => 'DELETE',
        'timeout' => 10,
    ] );
    if ( is_wp_error( $response ) ) return $response;

    return [
        'code' => wp_remote_retrieve_response_code( $response ),
        'body' => json_decode( wp_remote_retrieve_body( $response ), true ),
    ];
}

/**
 * Inject a visible banner into the page for demo clarity.
 * Called from various hooks to show which system handled a request.
 */
function msb_banner( $message, $color = '#2271b1' ) {
    add_action( 'wp_footer', function () use ( $message, $color ) {
        printf(
            '<div style="position:fixed;bottom:0;left:0;right:0;background:%s;color:#fff;'
            . 'text-align:center;padding:10px 20px;font-family:monospace;font-size:14px;'
            . 'z-index:9999;box-shadow:0 -2px 6px rgba(0,0,0,0.3);">⚙️ %s</div>',
            esc_attr( $color ),
            esc_html( $message )
        );
    } );
}
