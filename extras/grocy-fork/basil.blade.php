<!DOCTYPE html>
<html lang="{{ GROCY_LOCALE }}"
	dir="{{ $dir }}">

<head>
	<meta charset="utf-8">
	<meta name="viewport"
		content="width=device-width, initial-scale=1, viewport-fit=cover">
	<meta name="robots"
		content="noindex,nofollow">
	<meta name="theme-color"
		content="#422939">
	<link rel="icon"
		type="image/png"
		sizes="32x32"
		href="{{ $U('/basil-ui/assets/icons/favicon-32.png', true) }}">
	<link rel="apple-touch-icon"
		href="{{ $U('/basil-ui/assets/icons/apple-touch-icon.png', true) }}">
	<title>Basil</title>

	<link href="{{ $U('/basil-ui/basil.css?v=', true) }}{{ $version }}"
		rel="stylesheet">

	<script>
		window.BasilConfig = {
			baseUrl: '{{ $U('/') }}',
			classicUrl: '{{ $U('/stockoverview') }}',
			currency: '{{ GROCY_CURRENCY }}',
			calendarFirstDayOfWeek: '{{ GROCY_CALENDAR_FIRST_DAY_OF_WEEK }}',
			locale: '{{ str_replace('_', '-', GROCY_LOCALE) }}',
			mode: '{{ GROCY_MODE }}',
			userId: {{ GROCY_USER_ID }},
			userName: {!! json_encode(GROCY_USER_USERNAME) !!},
			userSettings: {!! json_encode($userSettings) !!},
			featureFlags: {!! json_encode($featureFlags) !!}
		};
	</script>
</head>

<body>
	<div id="app"></div>
	@foreach(['app', 'camera', 'lookup', 'stock', 'audit', 'shop', 'scan', 'produce', 'plan', 'ai', 'ideas', 'settings'] as $script)
	<script src="{{ $U('/basil-ui/' . $script . '.js?v=', true) }}{{ $version }}"></script>
	@endforeach
</body>

</html>
