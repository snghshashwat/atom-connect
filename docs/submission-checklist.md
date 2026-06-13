# Submission Checklist

## Required Deliverables

- Source code repository: this project folder after pushing to GitHub/GitLab.
- Live demo URL or locally runnable build: `npm install && npm run dev`.
- Architecture diagram/write-up: `docs/architecture.md`.
- Login credentials:
  - Agent: `maya@atom.dev` / `agent`
  - Agent: `dev@atom.dev` / `agent`
  - Admin: `admin@atom.dev` / `admin`
- Demo video: record the final product demo and upload the video link in the
  Unstop demo video field.
- README: `README.md`.

## Suggested Demo Script

1. Open the app and sign in as Maya.
2. Create a support session titled around a realistic issue.
3. Copy the invite link.
4. Open the invite link in another browser/profile and join as a customer.
5. Join the room from both sides and show that both participants see/hear each
   other.
6. Toggle mic/camera from either side.
7. Send chat messages both ways.
8. Share an image/PDF from chat.
9. Start and stop recording from the agent controls.
10. End the session as the agent.
11. Open the session record and show participants, events, chat, file, and
    recording status.
12. Sign in as admin and show live/history dashboard plus `/api/metrics`.

## Known Limitations

- The demo store is JSON-file based. It is good for judging and local demos, but
  production should use Postgres/Mongo/DynamoDB and object storage.
- Recording is composed in the agent browser and uploaded to the server, avoiding
  a heavy ffmpeg pipeline for the hackathon build.
- Remote deployment requires a host that supports long-lived Node processes and
  reachable mediasoup RTC ports.
- HTTPS is required by browsers for camera/microphone on non-localhost domains.
