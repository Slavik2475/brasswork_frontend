// Where the review API lives.
// Any page can be pointed at a different API with ?api=http://host:port.
// Otherwise local development talks to the API started from the backend repo,
// and the deployed site talks to the Render web service.
(function () {
  var host = window.location.hostname;
  var isLocal = host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  window.BRASSWORK_API = isLocal
    ? "http://127.0.0.1:8000"
    : "https://brasswork-backend.onrender.com";
})();
