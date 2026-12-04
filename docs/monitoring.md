# Surveillance du portfolio et Telegram

Le code est prêt pour GitHub Actions. Le calendrier reste inactif tant que la variable de dépôt `MONITORING_ENABLED` n'est pas `true`. La présence du workflow dans une branche locale ne l'active pas : il doit être présent dans la branche par défaut du dépôt distant.

## Contrôles

Le workflow contrôle environ toutes les dix minutes l'accueil, sept tables publiques Supabase, les refus de lecture de six tables privées, jusqu'à cent images du Storage/site, quatre couvertures via l'optimiseur Vercel, les commentaires et la redirection de téléchargement du CV. Il ne suit pas les redirections, URL signées ni images hébergées sur d'autres domaines. Il n'utilise pas de clé service_role. Un refus inattendu ou une réponse 200 sur une table normalement privée demande investigation ; ce contrôle n'affirme pas qu'une fuite de données a eu lieu.

Deux tentatives au maximum confirment les échecs, quatre requêtes au maximum s'exécutent simultanément, chaque requête a un délai de dix secondes et l'ensemble des sondes est borné à deux minutes. Les résultats ne contiennent ni lignes de commentaires/messages ni clés. Une première panne confirmée est notifiée, puis un changement des contrôles en échec, puis le retour à la normale. Une livraison Telegram non confirmée ne marque pas l'alerte comme envoyée.

Un audit quotidien des dépendances complète les sondes : il signale les avis élevés/critiques, leur évolution et leur disparition. Le contrôle du registre inclut les dépendances de développement ; il ne tente pas d'exploiter les vulnérabilités signalées.

## 1. Créer le bot personnel

Dans Telegram, ouvrir le compte officiel [BotFather](https://t.me/BotFather), utiliser `/newbot`, choisir un nom et un nom d'utilisateur. Conserver le token dans un gestionnaire de secrets, puis ouvrir son bot et lui envoyer `/start`.

Pour obtenir le `chat_id`, utiliser localement `getUpdates` via la [Bot API officielle](https://core.telegram.org/bots/api#getupdates) après ce `/start`. Ne pas placer le token dans un lien de navigateur partagé, un fichier versionné ou le chat. Le script de configuration ci-dessous affiche uniquement les identifiants des conversations, pas les messages ni le token :

```powershell
$botSecret = Read-Host 'Token du bot Telegram' -AsSecureString
$botCredential = [System.Net.NetworkCredential]::new('', $botSecret)
try {
  $updates = Invoke-RestMethod -Uri ('https://api.telegram.org/bot' + $botCredential.Password + '/getUpdates')
  $updates.result | ForEach-Object { if ($_.message.chat.id) { $_.message.chat.id } } | Select-Object -Unique
} catch {
  Write-Error 'Lecture Telegram non confirmée. Vérifier le token localement sans afficher la requête.'
} finally {
  Remove-Variable botCredential,botSecret,updates -ErrorAction SilentlyContinue
}
```

Si la liste est vide, envoyer `/start` au bot et relancer. Aucun webhook n'est nécessaire pour envoyer les alertes. Les notifications utilisent le texte simple et n'incluent pas de données de visiteurs.

## 2. Configurer GitHub

Dans le dépôt GitHub, `Settings → Secrets and variables → Actions`, ajouter ces **Repository secrets** :

| Secret | Valeur |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | Token fourni par BotFather |
| `TELEGRAM_CHAT_ID` | Identifiant numérique du chat personnel, ou du groupe prévu |
| `MONITOR_SUPABASE_ANON_KEY` | Clé publique `anon`/publishable du projet, jamais secret/service_role |

Variables facultatives : `MONITOR_SITE_URL` et `MONITOR_SUPABASE_URL` pour remplacer les deux origines déjà définies dans le workflow. `MONITOR_REQUIRED_COLLECTIONS` vaut par défaut `projects,certificates,tech_stack` : ces collections actuellement peuplées doivent rester non vides. Cela détecte aussi une politique RLS qui cacherait les contenus avec HTTP 200. Si une catégorie est volontairement vidée, adapter explicitement cette liste. Les services et autres collections facultatives peuvent être vides. Laisser `MONITORING_ENABLED` absent ou à `false` pendant les tests.

## 3. Vérifier avant activation

1. Livrer le workflow dans la branche par défaut du dépôt après validation des changements.
2. Dans `Actions → Portfolio monitoring → Run workflow`, choisir `availability` et garder `dry_run=true`. Vérifier que le rapport est sain et ne contient pas de secret.
3. Lancer `mode=test`, `dry_run=false`, puis constater la réception du message sur Telegram. L'acceptation API seule ne remplace pas cette constatation.
4. Lancer `dependencies`, d'abord en mode sec.
5. Ajouter `MONITORING_ENABLED=true` dans les variables du dépôt pour activer les contrôles automatiques. Le premier contrôle sain reste silencieux.

Ne jamais interrompre le vrai site pour tester une alerte. Utiliser les tests automatisés et une cible de test pour simuler une panne et un rétablissement.

## Mode local

Le script ne charge aucun `.env` automatiquement. Lui fournir explicitement uniquement les variables nécessaires, puis :

```bash
node scripts/monitor-portfolio.mjs --dry-run
node scripts/monitor-portfolio.mjs --test-alert --dry-run
node scripts/monitor-portfolio.mjs --audit-file artifacts/dependency-audit.json --dry-run
```

Le mode sec n'envoie aucun message et ne modifie pas l'état des notifications. La sortie est 1 si un contrôle échoue, 0 sinon. Aucun token Telegram n'est requis pour un contrôle en mode sec. L'état, constitué d'une empreinte et d'un horodatage, est enregistré sous `artifacts/monitor-state/` uniquement lors d'une exécution active.

## Limites et sécurité

- GitHub peut retarder ou supprimer des exécutions planifiées. Dans un dépôt public, il peut désactiver le calendrier après soixante jours sans activité. Vérifier régulièrement la date de dernière exécution et prévoir une surveillance indépendante supplémentaire si la disponibilité est importante. [Documentation GitHub](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).
- Le cache GitHub peut être évincé. Une alerte peut alors être répétée ; ne pas considérer le cache comme un historique d'incidents garanti. Un échec de livraison réseau peut aussi laisser incertaine une réception Telegram.
- Aucun nouvel abonnement n'est requis par le code, mais quotas et facturation Actions restent ceux du compte. Lancer un contrôle sans installer les dépendances de l'application limite les ressources consommées ; l'audit quotidien lit le lockfile.
- Les sondes ne détectent pas tout piratage, une lecture malveillante discrète ni un attaquant qui modifie également le moniteur. L'export des journaux Auth/SQL et les alertes de changements de rôles/RLS demandent une configuration supplémentaire distincte.
- Une alerte HTTP ne mesure ni le contraste d'un logo ni le rendu WebGL. Les copies PostgreSQL et Storage et les tests de restauration restent nécessaires. La surveillance ne garantit pas l'absence de pause Supabase.
- Pour arrêter les contrôles, remettre `MONITORING_ENABLED=false`. En cas de fuite du token, le révoquer auprès de BotFather et remplacer le secret GitHub.
