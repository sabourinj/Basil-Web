# Serving Basil Web from a Grocy fork

Basil Web doesn't need this: it runs standalone against stock Grocy. This is for when you run your own Grocy
fork and want Basil Web at `/basil` behind Grocy's normal login (no API key).

1. Copy the `.js` files (all but `config.js` and `mock.js`), `basil.css` and the `assets/` folder from
   `basil/www/` to the fork's `public/basil-ui/`.
2. Copy `basil.blade.php` to the fork's `views/`. It injects Grocy's settings as `window.BasilConfig`.
3. In `routes.php`, inside the first route group:

   ```php
   $group->get('/basil', [SystemController::class, 'BasilUi']);
   ```

4. In `controllers/SystemController.php`:

   ```php
   public function BasilUi(Request $request, Response $response, array $args)
   {
       return $this->RenderPage($response, 'basil');
   }
   ```

5. Optionally, link to it from the classic navbar in `views/layout/default.blade.php`, inside
   `<ul class="navbar-nav ml-auto">`:

   ```blade
   @if(GROCY_AUTHENTICATED)
   <li class="nav-item">
       <a class="nav-link discrete-link" href="{{ $U('/basil') }}"><i class="fa-solid fa-leaf"></i> {{ $__t('New UI') }}</a>
   </li>
   @endif
   ```
