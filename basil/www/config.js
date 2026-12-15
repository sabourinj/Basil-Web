// How Basil Web reaches Grocy. The Docker image replaces this file when it starts
// (see basil/rootfs/usr/local/bin/basil-start). Hosted as plain files, Basil Web asks
// for a Grocy URL and API key, and settings, features and the user come from the API.
window.BasilConfig = window.BasilConfig || { standalone: true };
