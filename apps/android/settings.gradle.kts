pluginManagement {
    repositories {
        google {
            content {
                includeGroupByRegex("com\\.android.*")
                includeGroupByRegex("com\\.google.*")
                includeGroupByRegex("androidx.*")
            }
        }
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "inclusion-android"

// :domain is the pure-JVM engine (conformance-tested). :records maps records to facts, :application
// holds the ports and use cases, :infra implements the ports (the only module with Firebase, network
// or crypto), and :app is the Compose UI and composition root.
include(":domain", ":records", ":application", ":infra", ":app")
