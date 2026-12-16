<script module>
  import { nav1 } from '$lib/nav1.js'
  import { nav2 } from '$lib/nav2.js'
  import { goto } from '$app/navigation'
  import { browser } from '$app/environment'
  import { 
    isSignInWithEmailLink, 
    signInWithEmailLink, 
    /* signInWithEmailAndPassword, setPersistence, browserLocalPersistence, getAdditionalUserInfo, */ 
    updateProfile, 
    /* createUserWithEmailAndPassword, */ 
    onAuthStateChanged, 
    signInWithPopup, 
    signInWithCustomToken, 
    GoogleAuthProvider, 
    FacebookAuthProvider, 
    linkWithCredential, 
    signOut 
  } from 'firebase/auth'
  import { firebaseAuth/* , signInWithGoogle */ } from '$lib/firebase'
  import { authUser, email } from '$lib/authStore'
  import { navLinkActive, navSubgroupActive } from '$lib/navActive.js'
  import ReceptsarokLogo from '$lib/components/ReceptsarokLogo.svelte'
  // Imported, not from static/: Vite gives them hashed /_app/immutable/ URLs, which the
  // browser caches for a year instead of revalidating on every page (AGENTS.md › Netlify costs).
  import logoUrl from '$lib/assets/logo-diabetes.svg'
  import iconOnSecondaryUrl from '$lib/assets/icon-on-secondary.svg'
</script>

<script>
  // @ts-nocheck

  export let actual

  // Header link colours. Exactly one background class is applied, so a static
  // bg-* can never override the active one (Tailwind order, not class order,
  // decides). Inactive: the bar colour with a hover/focus tint. Active: a white
  // pill, or the Receptsarok orange pill for that item (dark text on the orange).
  function navItemClass(active, rs = false) {
    if (!active) return 'bg-nav !text-nav-content hover:bg-nav-content/10 focus-visible:bg-nav-content/10 focus-visible:outline-none'
    return rs ? 'bg-rs-brand !text-rs-brand-content' : 'bg-nav-content !text-nav'
  }
  // Group toggles (Partnereink, Kezelés…) that contain the current page. Desktop:
  // the white pill, since the dropdown opens in its own box. Mobile: only a light
  // tint, because the open group sits directly above the active page's white pill
  // and two stacked white pills merge into one block.
  function navGroupClass(active) {
    if (!active) return navItemClass(false)
    return 'bg-nav-content !text-nav max-md:bg-nav-content/15 max-md:!text-nav-content'
  }

  let _open_nav = false, target
  let mobileQuery = ''
  let collapse = null
  let lastClickedCat = null
  let shouldToggleOff = false

  const closeAllCollapses = () => {
    collapse = null
    lastClickedCat = null
    shouldToggleOff = false
  }

  // Reactive statement to handle toggle when same collapse is clicked
  $: if (shouldToggleOff && collapse === lastClickedCat && collapse !== null) {
    const catToClose = collapse
    collapse = null
    lastClickedCat = null
    shouldToggleOff = false
    // Uncheck the radio
    if (typeof document !== 'undefined') {
      const radios = document.querySelectorAll(`input[name="collapse"][value="${catToClose}"]`)
      radios.forEach(radio => radio.checked = false)
    }
  }

  const handleCollapseClick = (cat, event) => {
    // This might not fire if radio is clicked instead
  }

  const handleRadioClick = (cat, event) => {
    // This fires BEFORE bind:group updates collapse
    const currentState = collapse
    
    // If clicking the same radio that's already checked, toggle it off
    if (currentState === cat) {
      // Set flag - reactive statement will handle closing after bind:group updates
      lastClickedCat = cat
      shouldToggleOff = true
    } else {
      // Opening a new collapse
      lastClickedCat = null
      shouldToggleOff = false
    }
  }

  const handleRadioChange = (cat, event) => {
    // Update last clicked for next time
    if (collapse === cat) {
      lastClickedCat = cat
    }
  }

  const handleCollapseKeydown = (cat, event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      handleCollapseClick(cat, event)
    }
  }

  const _scrollIntoView = async (event) => {
    event.preventDefault()
    target = event.target.getAttribute('href') || event.target.parentElement.getAttribute('href') || null
    if (target) {
      _open_nav = false
      await new Promise(resolve => setTimeout(resolve, 500))
      const el = document.querySelector(target)
      el.scrollIntoView({block: 'start', behavior: 'smooth', offset: { top: 64 } })
    } else { // open dropdown
      const el = event.target.parentElement
      await new Promise(resolve => setTimeout(resolve, 50))
      el.scrollIntoView({ block: 'center', behavior: 'smooth', offset: { top: 128 } })
    }
    target = null
  }

  const handleLogout = () => {
    signOut(firebaseAuth)
      .then(() => {
        // $authUser = undefined
        // goto('/login');
      })
      .catch((error) => {
        // Error handling
      })
    _open_nav = false
  }

  let displayName //, password
  let success = undefined;

  onAuthStateChanged(firebaseAuth, (user) => {
    if (user) {
      // console.log({user})
      // User is signed in, update your state accordingly
      authUser.set({ 'uid': user.uid, 'email': user.email, 'displayName': user.displayName || displayName })
      linkPendingFacebook(user)
      // console.log(authUser)
    } else {
      // User is signed out
      authUser.set(undefined)
    }
    // console.log('onAuthStateChanged', user)
  })

  const provider = new GoogleAuthProvider();

  const signInWithGoogle = () => {
    signInWithPopup(firebaseAuth, provider)
      .then((result) => {
        // This gives you a Google Access Token. You can use it to access the Google API.
        const credential = GoogleAuthProvider.credentialFromResult(result);
        const token = credential.accessToken;
        // The signed-in user info.
        // const user = result.user;
        $authUser = result.user;
        // console.log("Successfully signed in with Google!", $authUser);
        // ... You can now update your UI to show the user is logged in
      })
      .catch((error) => {
        // Handle Errors here.
        const errorCode = error.code;
        const errorMessage = error.message;
        // The email of the user's account used.
        // const email = error.customData?.email;
        // The AuthCredential type that was used.
        const credential = GoogleAuthProvider.credentialFromError(error);
        console.error("Error during Google sign-in:", errorMessage);
        success = false;
      });
  }

  const google_login = () => {
    mod_login.close()
    signInWithGoogle()
  }

  const facebookProvider = new FacebookAuthProvider();
  facebookProvider.addScope('email');

  // Facebook credential waiting to be linked: set when the Facebook email already
  // belongs to an account created with Google or an email code. Firebase allows one
  // account per email, so the user signs in with the existing method first and the
  // Facebook credential is then linked to that account (linkPendingFacebook).
  // Kept in memory only: both the Google popup and the email code keep this page, so it
  // survives them. It is linked only to an account with the same email.
  let pendingFacebookCred = null, pendingFacebookEmail = null

  const linkPendingFacebook = (user) => {
    if (!pendingFacebookCred) return
    const cred = pendingFacebookCred, credEmail = pendingFacebookEmail
    pendingFacebookCred = pendingFacebookEmail = null
    if (!credEmail || user.email?.toLowerCase() !== credEmail.toLowerCase()) return
    linkWithCredential(user, cred)
      .then(() => { success = true })
      .catch((error) => console.error('Error linking Facebook account:', error.message))
  }

  const signInWithFacebook = () => {
    signInWithPopup(firebaseAuth, facebookProvider)
      .catch((error) => {
        if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') return
        if (error.code === 'auth/account-exists-with-different-credential') {
          pendingFacebookCred = FacebookAuthProvider.credentialFromError(error)
          pendingFacebookEmail = error.customData?.email || null
          success = 'facebook-exists'
        } else {
          console.error('Error during Facebook sign-in:', error.message)
          success = false
        }
        mod_login.showModal()
      });
  }

  const facebook_login = () => {
    mod_login.close()
    success = undefined
    signInWithFacebook()
  }

  // Email sign-in with a 6-digit code: /api/auth/email-code emails the code,
  // /api/auth/email-code/verify checks it and returns a Firebase custom token
  // ($lib/server/emailLoginCode.ts). The whole flow stays in this modal.
  let codeStep = false, loginCode = '', codeBusy = false, codeMessage = ''

  const waitText = (seconds) =>
    seconds < 120 ? `${seconds} másodperc` : `${Math.ceil(seconds / 60)} perc`

  const postJson = async (url, body) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
    return { status: res.status, data: await res.json().catch(() => ({})) }
  }

  async function send_code() {
    if (codeBusy) return
    codeBusy = true
    codeMessage = ''
    try {
      const { status, data } = await postJson('/api/auth/email-code', { email: $email })
      if (status === 200) {
        codeStep = true
        loginCode = ''
        success = 'code-sent'
        setTimeout(() => document.getElementById('login-code')?.focus(), 0)
      } else if (data.error === 'rate_limited') {
        success = undefined
        codeMessage = `Túl sok kódkérés. Próbáld újra ${waitText(data.retryAfter ?? 60)} múlva.`
      } else if (data.error === 'invalid_email') {
        success = undefined
        codeMessage = 'Kérlek, adj meg egy érvényes Email címet.'
      } else {
        success = false
      }
    } catch {
      success = false
    } finally {
      codeBusy = false
    }
  }

  async function verify_code() {
    if (codeBusy) return
    codeBusy = true
    codeMessage = ''
    try {
      const { status, data } = await postJson('/api/auth/email-code/verify', { email: $email, code: loginCode })
      if (status === 200 && data.token) {
        // onAuthStateChanged sets authUser and links a pending Facebook credential.
        await signInWithCustomToken(firebaseAuth, data.token)
        codeStep = false
        loginCode = ''
        success = true
        // Without a display name the modal stays open and asks for it (the {:else} branch).
        if (firebaseAuth.currentUser?.displayName) mod_login.close()
      } else if (data.error === 'invalid') {
        codeMessage = `Hibás kód. Még ${data.remaining} próbálkozásod van.`
      } else if (data.error === 'expired') {
        codeMessage = 'A kód lejárt. Kérj új kódot.'
      } else if (data.error === 'locked') {
        codeMessage = 'Túl sok hibás próbálkozás. Kérj új kódot.'
      } else if (data.error === 'invalid_request') {
        codeMessage = 'A kód 6 számjegyből áll.'
      } else {
        success = false
      }
    } catch {
      success = false
    } finally {
      codeBusy = false
    }
  }

  const change_email = () => {
    codeStep = false
    loginCode = ''
    codeMessage = ''
    success = undefined
  }

  // Legacy: sign-in links emailed before the switch to 6-digit codes. Nothing sends
  // links any more; this only completes one that is opened from an old email.
  // const auth = getAuth();
  if (browser && isSignInWithEmailLink(firebaseAuth, window.location.href)) {
    // Additional state parameters can also be passed via URL.
    // This can be used to continue the user's intended action before triggering
    // the sign-in operation.
    // Get the email if available. This should be available if the user completes
    // the flow on the same device where they started it.
    let email = window.localStorage.getItem('emailForSignIn');
    // let displayName = window.localStorage.getItem('displayName');
    if (!email) {
      // User opened the link on a different device. To prevent session fixation
      // attacks, ask the user to provide the associated email again. For example:
      email = window.prompt('Kérlek, add meg újra az email címed')
      // displayName = window.prompt('Kérlek, add meg a neved')
    }
    // The client SDK will parse the code from the link for you.
    signInWithEmailLink(firebaseAuth, email, window.location.href)
      .then(async (result) => {
        // Check if user has a display name
        if (!firebaseAuth.currentUser?.displayName) {
          /* displayName = window.prompt('Kérjük, add meg a neved');
          if (displayName) {
            try {
              await updateProfile(firebaseAuth.currentUser, {
                displayName: displayName
              });
              // Update the local state
              $authUser = {
                ...$authUser,
            displayName: displayName
              };
            } catch (error) {
              console.error('Error updating profile:', error);
            }
          } */
          mod_login.showModal()
        }
        
        // Clear email from storage
        window.localStorage.removeItem('emailForSignIn');
        success = true;
        // goto location.href without parameters
        goto(location.href.split('?')[0])
      })
      .catch((error) => {
        // Some error occurred, you can inspect the code: error.code
        // Common errors could be invalid email and invalid or expired OTPs.
        console.log(error)
        success = false
        mod_login.showModal()
      });
  }

  async function setDisplayName() {
    if ($authUser && displayName) {
      try {
        await updateProfile(firebaseAuth.currentUser, {
          displayName: displayName
        });
        // Update the local state
        $authUser = {
          ...$authUser,
          displayName: displayName
        };
        mod_login.close()
      } catch (error) {
        console.error('Error updating profile:', error);
      }
    }
  }

  const user_click = () => {
    if ($authUser) {
      _open_nav = false
      mod_logout.showModal()
    } else {
      _open_nav = false
      mod_login.showModal()
    }
  }
  
</script>

<nav class="sticky top-0 z-40 hover:z-50 bg-nav text-nav-content navbar border-b border-nav-content/10 max-md-block max-md:flex-col justify-top py-0 min-h-12 h-12 max-md:overflow-y-auto">
  <!-- <label for="mobile-nav" aria-label="open sidebar" class="top-0 left-0 bg-nav z-50 btn btn-lg btn-square btn-ghost md:hidden text-nav-content">
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      class="h-6 w-6 stroke-current">
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        stroke-width="2"
        d="M4 6h16M4 12h16M4 18h16"></path>
    </svg>
  </label> -->
  <div class="max-md:sticky max-md:top-0 h-12 flex-none items-center flex justify-between max-md:w-full bg-nav z-50">
    <a class="block" href="/" onclick={() => _open_nav = false}>
      <img class="h-10 md:max-lg:hidden" src={logoUrl} alt="diabetes.hu">
      <img class="w-10 h-10 max-md:hidden lg:hidden" src={iconOnSecondaryUrl} alt="diabetes.hu">
    </a>
    <label for="mobile-nav" aria-label="Menü megnyitása" class="bg-nav z-50 btn btn-square btn-ghost md:hidden text-nav-content hover:bg-nav-content/10">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        class="h-6 w-6 stroke-current">
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="2"
          d="M4 6h16M4 12h16M4 18h16"></path>
      </svg>
    </label>
  </div>
  <input id="mobile-nav" type="checkbox" bind:checked={_open_nav}/>
  <ul class="ml-auto max-md:mx-auto max-md:w-full max-md:max-w-sm overflow---y-auto">
    <!-- svelte-ignore a11y-no-noninteractive-tabindex -->
    {#each Object.keys(nav1) as cat}
      <!-- svelte-ignore a11y-no-noninteractive-tabindex -->
      <li tabindex="0" class="first:max-md:pt-8 drop-col collapse-arrow dropdown-hover dropdown-end text-nowrap"><!-- md:inline-block onblur={_uncheck} -->
        {#if typeof nav1[cat] === 'string'}
          <a href="{nav1[cat]}" class="relative max-md:p-4 md:py-2 rounded-sm md:menu-title text-nowrap font-medium transition-[color,background-color] duration-200 ease-out {navItemClass(navLinkActive(actual, nav1[cat]), cat === 'Receptsarok')}" onclick={() => { _open_nav = false; closeAllCollapses(); }}>{cat === 'Receptsarok' ? 'RECEPTSAROK' : cat}</a>
        {:else}
          <input type="radio" name="collapse" class="md:hidden" bind:group={collapse} value={cat} onclick={(e) => handleRadioClick(cat, e)} onchange={(e) => { handleRadioChange(cat, e); _scrollIntoView(e); }}/>
          <!-- svelte-ignore a11y_invalid_attribute – same element as sibling links; # prevented in onclick -->
          <a href="#" tabindex="0" class="relative max-md:collapse-title max-md:!min-h-0 max-md:!p-4 max-md:!pr-12 md:py-2 rounded-sm md:menu-title text-nowrap font-medium no-underline transition-[color,background-color] duration-200 ease-out {navGroupClass(navSubgroupActive(actual, nav1[cat]))}" onclick={(e) => { e.preventDefault(); handleCollapseClick(cat, e) }} onkeydown={(e) => handleCollapseKeydown(cat, e)}>{cat}</a>
          <ul tabindex="0" class="!z-0 menu max-md:w-full flex-nowrap max-md:collapse-content dropdown-content md:rounded-md text-nav-content py-0 max-md:pt-1 md:p-2 bg-nav">
            {#each Object.keys(nav1[cat]) as subcat}
              <li class=""><a class="p-2 text-nowrap {navItemClass(navLinkActive(actual, nav1[cat][subcat]))}" href={nav1[cat][subcat]} onclick={() => _open_nav = false}>{subcat}</a></li>
            {/each}
          </ul>
        {/if}
      </li>
    {/each}
    {#each Object.keys(nav2) as cat}
      <!-- svelte-ignore a11y-no-noninteractive-tabindex -->
      <li tabindex="0" class="collapse collapse-arrow md:hidden text-nowrap"><!-- md:inline-block onblur={_uncheck} -->
        {#if typeof nav2[cat] === 'string'}
          <a href="{nav2[cat]}" class="relative max-md:p-4 md:p-2 rounded-sm md:menu-title text-nowrap font-medium transition-[color,background-color] duration-200 ease-out {navItemClass(navLinkActive(actual, nav2[cat]))}" onclick={() => { _open_nav = false; closeAllCollapses(); }}>{cat}</a>
        {:else}
          <input type="radio" name="collapse" class="md:hidden" bind:group={collapse} value={cat} onclick={(e) => handleRadioClick(cat, e)} onchange={(e) => { handleRadioChange(cat, e); _scrollIntoView(e); }}/>
          <!-- svelte-ignore a11y_invalid_attribute – same element as sibling links; # prevented in onclick -->
          <a href="#" tabindex="0" class="relative max-md:collapse-title max-md:!min-h-0 max-md:!p-4 max-md:!pr-12 md:p-2 rounded-sm md:menu-title text-nowrap font-medium no-underline transition-[color,background-color] duration-200 ease-out {navGroupClass(navSubgroupActive(actual, nav2[cat]))}" onclick={(e) => { e.preventDefault(); handleCollapseClick(cat, e) }} onkeydown={(e) => handleCollapseKeydown(cat, e)}>{cat}</a>
          <ul tabindex="0" class="!z-0 menu max-md:w-full flex-nowrap max-md:collapse-content dropdown-content md:rounded-md text-nav-content py-0 max-md:pt-1 md:p-2 bg-nav">
            {#each Object.keys(nav2[cat]) as subcat}
              <li class=""><a class="p-2 text-nowrap {navItemClass(navLinkActive(actual, nav2[cat][subcat]))}" href={nav2[cat][subcat]} onclick={() => _open_nav = false}>{subcat}</a></li>
            {/each}
          </ul>
        {/if}
      </li>
    {/each}
    <!-- svelte-ignore a11y-no-noninteractive-tabindex -->
    <!-- Mobile: inline search form (same GET /keres target as Search.svelte, same 4-character minimum).
         Outlined, not filled: a tinted fill read as a selected menu item. -->
    <li class="md:hidden max-md:px-2 max-md:py-1">
      <form action="/keres#lista" method="get" class="flex items-center rounded-sm border border-nav-content/60 focus-within:border-nav-content focus-within:bg-nav-content/10 transition-[border-color,background-color] duration-200 ease-out" onsubmit={() => { _open_nav = false; closeAllCollapses(); }}>
        <input type="search" name="q" bind:value={mobileQuery} placeholder="Keresés" aria-label="Keresés" minlength="4" title="Legalább 4 karakter" enterkeyhint="search" autocomplete="off" class="flex-1 min-w-0 bg-transparent !border-0 !rounded-none !p-4 text-base font-medium text-nav-content placeholder:text-nav-content/70 focus-visible:outline-none" />
        <button type="submit" aria-label="Keresés indítása" disabled={mobileQuery.length < 4} class="!border-0 !rounded-none !p-4 text-nav-content disabled:opacity-50 disabled:cursor-not-allowed">
          <svg class="h-[1em]" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
            <g stroke-linejoin="round" stroke-linecap="round" stroke-width="2.5" fill="none" stroke="currentColor">
              <circle cx="11" cy="11" r="8"></circle>
              <path d="m21 21-4.3-4.3"></path>
            </g>
          </svg>
        </button>
      </form>
    </li>
    <!-- Desktop: icon link scrolling to the Search band of the page -->
    <!-- svelte-ignore a11y-no-noninteractive-tabindex -->
    <li tabindex="0" class="drop-col text-nowrap max-md:!hidden"><!-- md:inline-block onblur={_uncheck} -->
      <a href="#search" aria-label="Keresés" onclick={ (e) => { closeAllCollapses(); _scrollIntoView(e); } } class="p-4 rounded-sm !text-nav-content text-nowrap font-medium transition-[color,background-color] duration-200 ease-out hover:bg-nav-content/10 focus-visible:bg-nav-content/10 focus-visible:outline-none">
        <svg class="inline h-[1em]" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
        <g
          stroke-linejoin="round"
          stroke-linecap="round"
          stroke-width="2.5"
          fill="none"
          stroke="currentColor"
        >
          <circle cx="11" cy="11" r="8"></circle>
          <path d="m21 21-4.3-4.3"></path>
        </g>
        </svg>
      </a>
    </li>
    <li class="drop-col text-nowrap max-md:p-2">
      <!-- Only the round icon carries a background; on mobile the "Felhasználó" label
           is plain menu text, so the row doesn't read as an input field. -->
      <button
        aria-labelledby="label-user"
        class="flex max-md:w-full items-center justify-between gap-3 max-md:!py-4 max-md:!px-2 md:!p-0 !border-0 !rounded-sm bg-transparent text-nav-content text-nowrap font-medium cursor-pointer transition-[background-color] duration-200 ease-out max-md:hover:bg-nav-content/10 focus-visible:outline-2 focus-visible:outline-nav-content"
        onclick={() => user_click()}>
        <span id="label-user" class="md:hidden">Felhasználó</span>
        <span class="flex size-8 shrink-0 items-center justify-center rounded-full {$authUser ? 'bg-primary text-primary-content' : 'bg-base-100 text-base-content'}">
          <svg class="inline size-[1rem]" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.5" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
          </svg>
        </span>
      </button>
    </li>
  </ul>
</nav>



<dialog id="mod_login" class="modal modal-bottom sm:modal-middle">
  <div class="modal-box">
    <button class="btn btn-sm !btn-circle btn-ghost absolute right-2 top-2 border-none" aria-label="Bezárás" onclick={()=>mod_login.close()}>✕</button>
    <h3 class="text-lg font-bold">Szia!</h3>
    {#if !$authUser}
    <p class="py-4">Az Email címed igazolása közösségi fiókkal vagy emailben küldött belépési kóddal történhet.</p>
    <fieldset class="fieldset flex gap-4 justify-center">
      <button class="btn btn-secondary !border-secondary h-8" onclick={() => google_login()}>Google fiók</button>
      <button class="btn btn-secondary !border-secondary h-8" onclick={() => facebook_login()}>Facebook fiók</button>
    </fieldset>
    <p class="text-center text-sm py-4">vagy</p>
    {#if !codeStep}
    <!-- preventDefault: without it the submit is a GET to the current page, which puts
         ?email= in the URL and reloads -->
    <form onsubmit={(e) => { e.preventDefault(); send_code() }}>
      <fieldset class="fieldset flex gap-4 items-center">
        <input
        id="email"
        name="email"
        type="email"
        autocomplete="email"
        autocorrect="off"
        autocapitalize="off"
        spellcheck="false"
        placeholder="Email cím"
        class="h-8 px-2 border border-primary rounded-md flex-1"
        required
        bind:value={$email}
        />
        <button class="btn btn-primary h-8" disabled={codeBusy}>Kód küldése</button>
      </fieldset>
    </form>
    {:else}
    <form onsubmit={(e) => { e.preventDefault(); verify_code() }}>
      <p class="text-sm pb-2">Elküldtük a 6 jegyű belépési kódot ide: <strong>{$email}</strong>. A kód 10 percig érvényes.</p>
      <fieldset class="fieldset flex gap-4 items-center">
        <input
        id="login-code"
        name="code"
        type="text"
        inputmode="numeric"
        autocomplete="one-time-code"
        pattern={'[0-9]{6}'}
        maxlength="6"
        placeholder="6 jegyű kód"
        aria-label="6 jegyű belépési kód"
        class="h-8 px-2 border border-primary rounded-md flex-1 tracking-[0.3em]"
        required
        bind:value={loginCode}
        />
        <button class="btn btn-primary h-8" disabled={codeBusy}>Belépés</button>
      </fieldset>
      <div class="flex justify-between gap-4 pt-2 text-sm">
        <button type="button" class="link" onclick={() => change_email()}>Másik Email cím</button>
        <button type="button" class="link" disabled={codeBusy} onclick={() => send_code()}>Új kód küldése</button>
      </div>
    </form>
    {/if}
    {#if codeMessage}
      <div class="flex-col py-2 px-2 mt-2 bg-warning text-warning-content text-center" role="alert">{codeMessage}</div>
    {/if}
    {#if success === false}
      <div class="flex-col py-2 mt-2 bg-error text-error-content text-center" role="alert">Hiba történt. Kérlek, próbáld újra.</div>
    {/if}
    {#if success === 'facebook-exists'}
      <div class="flex flex-col items-center gap-2 py-2 px-2 mt-2 bg-warning text-warning-content text-center">
        <span>Ezzel az Email címmel már van fiókod. Jelentkezz be a korábban használt módon (Google fiók vagy emailben kapott kód), és a Facebook fiókodat is hozzákapcsoljuk.</span>
        <button class="btn btn-secondary !border-secondary h-8" onclick={() => google_login()}>Belépés Google fiókkal és összekapcsolás</button>
      </div>
    {/if}
    <!-- Legal notice (docs/jogi/README.md, „Űrlapszövegek”). New tab: a half-finished
         code login stays open here. -->
    <p class="mt-4 text-xs opacity-70">
      A belépéssel elfogadod a <a class="link" href="/felhasznalasi-feltetelek" target="_blank" rel="noopener">Felhasználási feltételeket</a>.
      Hogyan kezeljük az adataidat: <a class="link" href="/adatkezelesi-tajekoztato" target="_blank" rel="noopener">Adatkezelési tájékoztató</a>.
    </p>
    {:else}
      <p class="py-4">Kérlek, add meg a neved.</p>
      <form onsubmit={(e) => { e.preventDefault(); setDisplayName() }}>
        <fieldset class="fieldset flex gap-4 items-center">
          <input
          id="name"
          name="name"
          type="text"
          placeholder="Név"
          class="h-8 px-2 border border-primary rounded-md flex-1"
          required
          aria-describedby="name-hint"
          bind:value={displayName}
          />
          <button class="btn btn-primary h-8">OK</button>
        </fieldset>
        <!-- Ranking-visibility hint (docs/jogi/README.md, „Űrlapszövegek”): this name is
             what the quiz sends and /kviz/tabella shows publicly. -->
        <p id="name-hint" class="mt-2 text-xs opacity-70">Ez a név megjelenik a DiabKVÍZ ranglistáján. Becenevet is választhatsz.</p>
      </form>
    {/if}
  </div>
  <form method="dialog" class="modal-backdrop">
    <button aria-label="Bezárás">✕</button>
  </form>
</dialog>

<dialog id="mod_logout" class="modal modal-bottom sm:modal-middle">
  <div class="modal-box">
    <button class="btn btn-sm btn-circle absolute right-2 top-2 border-none" aria-label="Bezárás" onclick={ () => mod_logout.close()}>✕</button>
    <h3 class="text-lg font-bold">Bejelentkezve, mint:</h3>
    <div class="grid xs:grid-cols-2 gap-4 max-w-screen-md mx-auto py-12 px-2">
      <p class="border border-primary bg-base-200 !h-full w-full p-2">{$authUser?.email}</p>
      <p class="border border-primary bg-base-200 !h-full w-full p-2">{$authUser?.displayName}</p>
    </div>
    <!-- <p class="py-4">Biztosan ki szeretnél jelentkezni?</p> -->
    <div class="modal-action flex-col gap-4">
      <button class="btn btn-sm mx-auto" onclick={ () => {mod_logout.close(); handleLogout()} }>Kijelentkezés</button>
    </div>
  </div>
  <form method="dialog" class="modal-backdrop">
    <button aria-label="Bezárás">✕</button>
  </form>
</dialog>

<!-- <dialog id="mod_reg" class="modal modal-bottom sm:modal-middle">
  <div class="modal-box">
    <h3 class="text-lg font-bold">Hello!</h3>
    <p class="py-4">Press ESC key or click the button below to close</p>
    <div class="modal-action flex-col gap-4">
      <button class="btn btn-sm btn-circle absolute right-2 top-2 border-none" aria-label="Bezárás" onclick={()=>mod_reg.close()}>✕</button>
      <form
      class="flex flex-col sm:flex-row gap-6 sm:gap-4 p-8 max-sm-space-y-4 max-sm:max-w-sm sm:w-10/12 mx-auto sm:justify-center"
      onsubmit={ () => register() }
      >
        <input
          type="email"
          placeholder="Email"
          class="h-8 px-2 border border-primary rounded-md"
          required
          bind:value={email}
        />
        <input
          type="password"
          placeholder="Password"
          class="h-8 px-2 border border-primary rounded-md"
          required
          bind:value={password}
        />
    
        <button type="submit" class="btn btn-sm">Register</button>
      </form>
      {#if success === false}
        <div class="flex-col py-2 bg-error text-error-content text-center">Hiba történt. Kérlek, próbáld újra.</div>
      {/if}
    </div>
  </div>
</dialog> -->

<style>
  @media (prefers-color-scheme: light) {
  }
  @media (prefers-color-scheme: dark) {
  }

  /* nav {
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
    --tw-bg-opacity: .85;
  } */

  #mobile-nav {
    display: none!important;
  }

  @media (width < 48rem) {
    nav:has(#mobile-nav:checked) {
      min-height: 100vh;
    }
    #mobile-nav ~ ul {
      transition: height 0.25s ease-in;
      /* overflow: hidden; */
      height: 0;
    }
    #mobile-nav:checked ~ ul {
      height: auto;
      height: calc-size(auto, size);
    }
    /* #mobile-nav:checked ~ ul > li{
      margin-block: 1rem;
    } */
    /* max-md:collapse-content is not .collapse-content – DaisyUI keeps content-visibility:hidden until checked~.collapse-content */
    li input:checked ~ ul {
      visibility: visible !important;
      display: block !important;
      content-visibility: visible !important;
      min-height: fit-content !important;
    }

    .collapse-arrow > a.max-md\:collapse-title::after {
      content: "";
      transform-origin: 75% 75%;
      pointer-events: none;
      top: 1.9rem;
      width: .5rem;
      height: .5rem;
      transition-property: all;
      transition-duration: .2s;
      transition-timing-function: cubic-bezier(.4,0,.2,1);
      display: block;
      position: absolute;
      inset-inline-end: 1.4rem;
      transform: translateY(-100%) rotate(45deg);
      box-shadow: 2px 2px;
    }

    .collapse-arrow:not(.collapse-close) > input[type="radio"]:checked ~ a.max-md\:collapse-title::after {
      transform: translateY(-50%) rotate(225deg);
    }
  }

  input:required:not(:valid) ~ button {
    pointer-events: none;
    user-select: none;
  }
  /* fieldset.required:not(:valid) ~ fieldset {
    display: none;
  } */

</style>