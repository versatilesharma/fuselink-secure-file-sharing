# Deploy to AWS

This creates real cloud resources. Usage at college-demo level should be small, but it is billed to your account once you pass any free allowance.

## 1. Prepare

1. Create an AWS account. In **Billing and Cost Management > Budgets**, create a small monthly budget with an email alert **before anything else**.
2. Create an IAM user or IAM Identity Center user for yourself. Don't use the root account for daily work.
3. Install the AWS CLI and the AWS SAM CLI.
4. Sign the CLI in with `aws configure` or `aws configure sso`. Never write access keys into the project files.

## 2. Deploy

From the project folder:

```
sam deploy --guided --stack-name fuselink --region ap-south-1 --capabilities CAPABILITY_IAM
```

Accept the default answers. When it says a function *has no authentication* and asks if that is okay, answer **y** for each one: the site is meant to be public, and the code checks passwords and owner tokens itself.

When it finishes, open the **WebsiteUrl** shown under Outputs.

## 3. Check it

- Upload a file with a 1-minute fuse, download it, then wait for it to expire.
- See the file in S3, the record in DynamoDB, and the logs in CloudWatch.
- Turn on X-ray mode. It should say "Live from Amazon Web Services".
- The cleanup job runs every 5 minutes, so the certificate can take that long. The link still stops working on the exact second.
- Right after deployment, S3 uploads may fail for a while until the new bucket's address is ready everywhere. Try again later.

To be emailed when the server-error alarm fires, open the alarm in CloudWatch and add an SNS notification.

## 4. Remove everything after your demo

Empty the bucket named in the **BucketName** output (S3 > select the bucket > Empty), then run:

```
sam delete --stack-name fuselink --region ap-south-1
```

`sam deploy --guided` also creates a stack called `aws-sam-cli-managed-default` that holds deployment packages. Empty its bucket and delete that stack too if you don't use SAM for anything else.
