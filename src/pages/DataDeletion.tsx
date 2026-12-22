
import React from "react";

export default function DataDeletion() {
  return (
    <div className="min-h-screen bg-white text-gray-800">
      <div className="max-w-4xl mx-auto px-6 py-12">

        <header className="mb-10">
          <h1 className="text-4xl font-bold mb-4">
            User Data Deletion
          </h1>
          <p className="text-gray-500">
            Last Updated: December 22, 2026
          </p>
        </header>

        <section className="space-y-6">

          <div>
            <h2 className="text-xl font-semibold mb-2">
              1. Introduction
            </h2>
            <p>
              SocialPilot respects your privacy and gives
              users the ability to request deletion of their
              personal information and connected social
              media account data.
            </p>
          </div>

          <div>
            <h2 className="text-xl font-semibold mb-2">
              2. How to Request Data Deletion
            </h2>
            <p>
              To request deletion of your SocialPilot data,
              follow these steps:
            </p>

            <ol className="list-decimal pl-6 space-y-2">
              <li>Send an email to smtmafia510@gmail.com.</li>
              <li>Use the subject: SocialPilot Data Deletion Request.</li>
              <li>Include the email address registered with SocialPilot.</li>
              <li>Mention that you want your account and associated data deleted.</li>
            </ol>
          </div>

          <div>
            <h2 className="text-xl font-semibold mb-2">
              3. Instagram Data
            </h2>
            <p>
              If you have connected an Instagram account,
              you may also request deletion of information
              associated with that connection.
            </p>
            <p>
              You can revoke SocialPilot's access through
              your Instagram or Meta account settings.
            </p>
          </div>

          <div>
            <h2 className="text-xl font-semibold mb-2">
              4. Data Deletion Process
            </h2>
            <p>
              After receiving a valid request, we will
              verify your identity and process the deletion
              of eligible personal information from our
              systems.
            </p>
            <p>
              Certain information may be retained where
              required by applicable laws or for legitimate
              security purposes.
            </p>
          </div>

          <div>
            <h2 className="text-xl font-semibold mb-2">
              5. Processing Time
            </h2>
            <p>
              We aim to process verified deletion requests
              within 30 days, subject to applicable legal
              requirements.
            </p>
          </div>

          <div>
            <h2 className="text-xl font-semibold mb-2">
              6. Contact Us
            </h2>
            <p>
              For data deletion requests, contact:
            </p>
            <p className="font-medium mt-2">
              Email: smtmafia510@gmail.com
            </p>
          </div>

        </section>

        <footer className="mt-12 pt-6 border-t text-sm text-gray-500">
          © 2026 SocialPilot. All rights reserved.
        </footer>

      </div>
    </div>
  );
}
