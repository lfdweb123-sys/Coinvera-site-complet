<?php
if (!defined('ABSPATH')) exit;

final class CVI_Settings {
  const OPT = 'cvi_settings';

  public static function defaults() {
    return ['api_base' => 'https://api.coinvera.me', 'public_key' => '', 'secret_enc' => '', 'webhook_secret_enc' => '', 'license_key' => '',
      'company_name' => '', 'company_address' => '', 'company_tax_id' => '', 'company_email' => '', 'company_logo' => '',
      'prefix' => 'FAC', 'due_days' => 14, 'default_tax' => '0', 'reminders_on' => 1, 'reminder_days' => '3,7,14',
      'tpl_invoice_subject' => 'Facture {number} de {company}',
      'tpl_invoice_body' => "Bonjour {customer},\n\nVeuillez trouver votre facture {number} d’un montant de {total}, à régler avant le {due}.\n\nVous pouvez la consulter et la payer en ligne (carte ou crypto) : {link}\n\nCordialement,\n{company}",
      'tpl_reminder_subject' => 'Rappel : facture {number} en retard',
      'tpl_reminder_body' => "Bonjour {customer},\n\nSauf erreur de notre part, la facture {number} ({total}), échue le {due}, n’est pas encore réglée.\n\nVous pouvez la payer en ligne (carte ou crypto) : {link}\n\nSi vous avez déjà payé, merci d’ignorer ce message.\n\nCordialement,\n{company}",
      'tpl_receipt_subject' => 'Paiement reçu : facture {number}',
      'tpl_receipt_body' => "Bonjour {customer},\n\nNous avons bien reçu votre paiement de {total} pour la facture {number}. Merci !\n\nVous pouvez consulter votre facture ici : {link}\n\nCordialement,\n{company}",
      'notify_admin' => 1, 'notify_email' => '', 'delete_on_uninstall' => 0];
  }
  public static function all() { $o = get_option(self::OPT, []); return wp_parse_args(is_array($o) ? $o : [], self::defaults()); }
  public static function get($k) { $a = self::all(); return $a[$k] ?? null; }
  public static function update(array $new) { update_option(self::OPT, array_merge(self::all(), $new), false); }

  // Les clés secrètes sont chiffrées au repos (libsodium, clé dérivée des sels WordPress), jamais renvoyées au navigateur.
  private static function key() { return hash('sha256', wp_salt('auth') . '|cvi', true); }
  public static function encrypt($plain) {
    if ($plain === '') return '';
    if (function_exists('sodium_crypto_secretbox')) { $n = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES); return 's1:' . base64_encode($n . sodium_crypto_secretbox($plain, $n, self::key())); }
    return 'p0:' . base64_encode($plain);
  }
  public static function decrypt($s) {
    $s = (string) $s;
    if (strpos($s, 's1:') === 0 && function_exists('sodium_crypto_secretbox_open')) {
      $b = base64_decode(substr($s, 3), true); if ($b === false || strlen($b) <= SODIUM_CRYPTO_SECRETBOX_NONCEBYTES) return '';
      $p = sodium_crypto_secretbox_open(substr($b, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES), substr($b, 0, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES), self::key());
      return $p === false ? '' : $p;
    }
    if (strpos($s, 'p0:') === 0) { $p = base64_decode(substr($s, 3), true); return $p === false ? '' : $p; }
    return '';
  }
  public static function secret() { return self::decrypt(self::get('secret_enc')); }
  public static function webhook_secret() { return self::decrypt(self::get('webhook_secret_enc')); }
  public static function license_set() { return strlen((string) self::get('license_key')) >= 10; }
  public static function configured() { return self::get('public_key') !== '' && self::secret() !== '' && self::license_set(); }
  public static function prefix() { $p = strtoupper((string) self::get('prefix')); return preg_match('/^[A-Z0-9]{1,10}\z/', $p) ? $p : 'FAC'; }
  public static function company_name() { $n = CVI_Util::one_line((string) self::get('company_name'), 120); return $n !== '' ? $n : CVI_Util::one_line(get_bloginfo('name'), 120); }
}
