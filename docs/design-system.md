# Design system FinPrêt

Ce document décrit les tokens et composants UI actuellement implémentés. Les fichiers de code restent la source de vérité pour les valeurs et le comportement.

## Sources

- Tokens CSS : `src/styles/tokens.css`
- Styles globaux : `src/index.css`
- Bouton : `src/components/ui/Button.tsx` et `src/components/ui/Button.css`
- Carte : `src/components/ui/Card.tsx` et `src/components/ui/Card.css`
- Un contour `:focus-visible` global est également défini dans `src/App.css`.

## Couleurs

Les couleurs de marque sont déclarées dans `:root` sous forme de propriétés personnalisées.

| Token | Valeur | Usage / correspondance |
| --- | --- | --- |
| `--color-deep-blue` | `#142C35` | Bleu profond de marque ; texte principal et fond du bouton primaire. |
| `--color-green` | `#279A78` | Vert de marque. |
| `--color-cream` | `#F7F5EF` | Crème de marque ; fond global et survol des boutons secondaire et ghost. |
| `--color-white` | `#FFF` | Blanc de marque ; texte sur le bouton primaire. |
| `--color-orange` | `#E8A04A` | Orange de marque. |
| `--color-red` | `#D95D5D` | Rouge de marque. |
| `--color-green-dark` | `#17684F` | Vert foncé complémentaire. |
| `--color-muted` | `#46585C` | Texte atténué. |

Les tokens sémantiques définissent les rôles courants :

| Token | Valeur |
| --- | --- |
| `--color-text-primary` | `var(--color-deep-blue)` |
| `--color-text-secondary` | `var(--color-muted)` |
| `--color-page` | `var(--color-cream)` |
| `--color-surface-raised` | `var(--color-white)` |
| `--color-border` | `rgb(20 44 53 / 12%)` |
| `--color-success-text` / `--color-success-background` | `#17684F` / `#EAF5F1` |
| `--color-information-text` / `--color-information-background` | `#142C35` / `#EAF1F3` |
| `--color-warning-text` / `--color-warning-background` | `#70420F` / `#FFF4E5` |
| `--color-error-text` / `--color-error-background` | `#8A2D2D` / `#FCEEEE` |

Pour un message d’état, associer le token de texte au fond de même état. Ne pas transmettre une information uniquement par la couleur. Vérifier le contraste des nouvelles combinaisons avant leur utilisation.

## Typographie

La pile système est `--font-family-base` : Inter si disponible, puis les replis UI sans-serif et système. Aucune police externe n’est chargée par le design system.

| Token | Valeur |
| --- | --- |
| `--font-size-xs` | `0.75rem` |
| `--font-size-sm` | `0.875rem` |
| `--font-size-base` | `1rem` |
| `--font-size-lg` | `1.125rem` |
| `--font-size-xl` | `1.25rem` |
| `--font-size-2xl` | `1.5rem` |
| `--font-size-3xl` | `2rem` |

Graisses disponibles : `--font-weight-regular` (`400`), `--font-weight-medium` (`500`), `--font-weight-semibold` (`600`) et `--font-weight-bold` (`700`). Hauteurs de ligne : `--line-height-tight` (`1.2`), `--line-height-normal` (`1.5`) et `--line-height-relaxed` (`1.65`). Les styles globaux utilisent la pile de base et la graisse régulière.

## Espacements, rayons et ombres

L’échelle d’espacement part de `4px`. Les valeurs en pixels ci-dessous correspondent à une taille racine de `16px`.

| Token | Valeur | Équivalent |
| --- | --- | --- |
| `--space-1` | `0.25rem` | `4px` |
| `--space-2` | `0.5rem` | `8px` |
| `--space-3` | `0.75rem` | `12px` |
| `--space-4` | `1rem` | `16px` |
| `--space-5` | `1.5rem` | `24px` |
| `--space-6` | `2rem` | `32px` |
| `--space-7` | `3rem` | `48px` |
| `--space-8` | `4rem` | `64px` |

Rayons : `--radius-control` (`0.5rem`), `--radius-card` (`1rem`) et `--radius-surface` (`3rem`). Ombres : `--shadow-subtle` (`0 0.25rem 1rem rgb(20 44 53 / 8%)`) et `--shadow-elevated` (`0 1.5rem 5rem rgb(20 44 53 / 12%)`).

## Responsive et layout

Les tokens ci-dessous préparent l'architecture responsive (navigation mobile/desktop des sous-lots suivants) ; ils ne signifient pas que la navigation est déjà implémentée et ne sont pas encore appliqués aux composants existants.

### Breakpoints

| Token | Valeur | Rôle |
| --- | --- | --- |
| `--breakpoint-small` | `34rem` | Adaptations des composants et des panneaux sur petit écran. |
| `--breakpoint-medium` | `48rem` | Passage de la navigation inférieure mobile à la sidebar desktop. |
| `--breakpoint-large` | `64rem` | Adaptation de la largeur et de la densité du contenu principal. |

Les variables CSS personnalisées ne peuvent pas être utilisées dans les conditions `@media`. Les valeurs des breakpoints doivent donc être répétées littéralement dans les media queries (par exemple `@media (min-width: 48rem)`), en restant cohérentes avec ces valeurs de référence déclarées dans `tokens.css`.

### Dimensions de layout

| Token | Valeur | Rôle |
| --- | --- | --- |
| `--layout-header-height` | `4rem` | Hauteur du header mobile. |
| `--layout-bottom-navigation-height` | `4.5rem` | Hauteur de la navigation inférieure mobile, hors safe area. |
| `--layout-sidebar-width` | `16rem` | Largeur de la sidebar desktop. |
| `--layout-content-max-width` | `64rem` | Largeur maximale du contenu principal. |

La hauteur de la navigation inférieure exclut la safe area : le futur layout ajoutera `env(safe-area-inset-bottom)` via `calc()` pour la barre elle-même et pour l'espacement de sécurité du contenu au-dessus d'elle. Pour les hauteurs de viewport, la stratégie retenue est `100vh` en fallback, puis `100dvh` lorsque disponible.

## Focus clavier et mouvement

Les tokens de focus sont `--focus-color` (`var(--color-deep-blue)`), `--focus-width` (`3px`) et `--focus-offset` (`4px`). `Button` les utilise dans son état `:focus-visible`. `App.css` définit aussi un contour global de mêmes dimensions pour les éléments qui reçoivent le focus visible.

Dans `index.css`, `prefers-reduced-motion: reduce` réduit les durées d’animation et de transition à `0.01ms`, limite les animations à une itération et désactive le défilement fluide. Les nouveaux composants doivent respecter cette règle globale.

## Composant `Button`

`Button` rend un véritable `<button>`. Ses props héritent de `ComponentPropsWithoutRef<'button'>` et ajoutent `variant` et `size`. Les valeurs par défaut sont `variant="primary"`, `size="medium"` et `type="button"`. `className` est ajouté aux classes du composant.

| Prop | Valeurs | Style actuel |
| --- | --- | --- |
| `variant` | `primary`, `secondary`, `ghost` | Primary : fond bleu profond et texte blanc. Secondary : fond surface élevée, bordure et texte bleu profond. Ghost : fond transparent et texte bleu profond. |
| `size` | `small`, `medium`, `large` | Small : hauteur min. `2.5rem`, padding `--space-2` / `--space-3`, rayon contrôle, texte `--font-size-sm`. Medium : hauteur min. `3.25rem`, padding `0.8rem 1.15rem`, rayon `0.7rem`, texte `0.95rem`, interligne `1.4`. Large : hauteur min. `3.5rem`, padding `--space-3` / `--space-5`, rayon contrôle, texte `--font-size-base`. |

Les trois variantes ont un focus visible. Hover et active ne s’appliquent pas quand le bouton est désactivé. Le primaire change sa luminosité au survol et à l’activation ; les variantes secondaire et ghost changent leur fond. Un bouton désactivé utilise `cursor: not-allowed` ; secondaire et ghost ont une opacité de `0.55`, tandis que le primaire conserve son opacité normale.

Exemple depuis un module situé dans `src/pages/` :

```tsx
import Button from '../components/ui/Button'

export function BudgetActions() {
  return (
    <Button variant="primary" size="medium" type="button">
      Continuer
    </Button>
  )
}
```

Pour une action indisponible, utiliser l’attribut natif `disabled`. Si une explication est nécessaire, la relier avec `aria-describedby` :

```tsx
<Button disabled aria-describedby="action-help">
  Commencer
</Button>
<p id="action-help">Cette action sera disponible prochainement.</p>
```

## Composant `Card`

`Card` rend un `<div>` natif. Ses props héritent de `ComponentPropsWithoutRef<'div'>` et ajoutent `padding`. La valeur par défaut est `medium`. `className` est composé avec les classes internes. Le style comprend `min-width: 0`, une bordure, le fond `--color-surface-raised`, le rayon `--radius-card` et l’ombre `--shadow-subtle`.

| Prop `padding` | Classe | Valeur |
| --- | --- | --- |
| `none` | `fp-card--padding-none` | `0` |
| `small` | `fp-card--padding-small` | `--space-4` (`1rem`) |
| `medium` | `fp-card--padding-medium` | `--space-5` (`1.5rem`) |
| `large` | `fp-card--padding-large` | `--space-6` (`2rem`) |

Exemple depuis un module situé dans `src/pages/` :

```tsx
import Card from '../components/ui/Card'

export function PreparationPanel() {
  return (
    <Card padding="large" className="preparation-panel">
      <h2>Préparatifs</h2>
      <p>Contenu de la section.</p>
    </Card>
  )
}
```

La carte n’ajoute pas de rôle interactif ni de comportement clavier. Utiliser un bouton ou un lien à l’intérieur pour une action ou une navigation.

## Conventions pour les futurs composants

- Nommer les composants React en PascalCase et typer leurs props.
- Préfixer leurs classes CSS avec `fp-` ; utiliser `--` pour les modificateurs, comme `fp-button--primary`.
- Réutiliser les tokens existants avant d’introduire une nouvelle valeur ; documenter toute nouvelle valeur dans les tokens.
- Partir d’un élément HTML natif adapté et transmettre ses attributs pertinents.
- Composer `className` avec les classes de base et les modificateurs.
- Garder les composants de présentation non interactifs tant qu’un besoin d’interaction n’est pas défini.
- Prévoir les états clavier, désactivé et erreur au niveau des composants qui les prennent en charge.

## Règles d’accessibilité

- Préférer les éléments HTML natifs : `<button>` pour une action, `<a>` pour une navigation, et des titres hiérarchisés pour structurer le contenu.
- Garder un indicateur `:focus-visible` clairement perceptible ; ne pas supprimer le contour sans remplacement visible.
- Donner aux contrôles un nom accessible, et associer les aides ou erreurs avec `aria-describedby` lorsque nécessaire.
- Utiliser l’état natif `disabled` pour les boutons indisponibles et fournir une explication lorsque leur indisponibilité n’est pas évidente.
- Ne pas utiliser la couleur comme seul signal et vérifier le contraste des nouvelles paires texte/fond.
- Vérifier les mises en page sur petit écran et respecter `prefers-reduced-motion`.
