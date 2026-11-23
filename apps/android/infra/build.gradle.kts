import java.security.KeyFactory
import java.security.spec.X509EncodedKeySpec
import java.util.Base64

plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.serialization)
}

android {
    namespace = "app.inclusion.infra"
    compileSdk = 37
    defaultConfig { minSdk = 28 }
    buildFeatures { buildConfig = true }
    buildTypes {
        // TRI-11: the sha256-only fallback (no signing key yet) exists only in debug builds.
        debug {
            buildConfigField("boolean", "ALLOW_UNSIGNED_BUNDLE", "true")
            // Cost control: debug builds never reach the paid cloud explainer (as on the web).
            buildConfigField("boolean", "ALLOW_CLOUD_EXPLAINER", "false")
        }
        release {
            buildConfigField("boolean", "ALLOW_UNSIGNED_BUNDLE", "false")
            buildConfigField("boolean", "ALLOW_CLOUD_EXPLAINER", "true")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions { unitTests.isReturnDefaultValues = true }
}

// The sweep test reads every module's sources and the Remote Config template.
tasks.withType<Test>().configureEach {
    inputs.files(fileTree(rootProject.projectDir) { include("*/src/main/**/*.kt", "*/src/debug/**/*.kt", "*/src/release/**/*.kt") }).withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.file(rootProject.file("../../firebase/remoteconfig.template.json")).withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(rootProject.file("../../packages/conformance/signing")).withPathSensitivity(PathSensitivity.RELATIVE)
}

// TRI-11 (contract C1): the trusted manifest keys ship as an asset copied from
// packages/conformance/signing/keys.json (never the test keys). A release build with no key, or with
// a key entry that doesn't parse, fails to build, so an unsigned path can never ship.
val signingKeys = rootProject.file("../../packages/conformance/signing/keys.json")

abstract class CopySigningKeys : DefaultTask() {
    @get:InputFile @get:PathSensitive(PathSensitivity.NONE) abstract val keys: RegularFileProperty
    @get:OutputDirectory abstract val out: DirectoryProperty

    @TaskAction
    fun copy() {
        val dir = out.get().asFile.resolve("signing")
        dir.mkdirs()
        keys.get().asFile.copyTo(dir.resolve("keys.json"), overwrite = true)
    }
}

abstract class CheckReleaseKeys : DefaultTask() {
    @get:InputFile @get:PathSensitive(PathSensitivity.NONE) abstract val keys: RegularFileProperty

    @TaskAction
    fun check() {
        @Suppress("UNCHECKED_CAST")
        val root = groovy.json.JsonSlurper().parse(keys.get().asFile) as? Map<String, Any?> ?: throw GradleException("keys.json is not an object")
        val list = root["keys"] as? List<*> ?: throw GradleException("keys.json has no keys array")
        if (list.isEmpty()) throw GradleException("TRI-11: keys.json has no signing key; a release build must verify signed manifests")
        for ((i, k) in list.withIndex()) {
            val m = k as? Map<*, *> ?: throw GradleException("keys.json entry " + i + " is not an object")
            for (f in listOf("keyId", "alg", "spki")) if ((m[f] as? String).isNullOrBlank()) throw GradleException("keys.json entry " + i + " has no " + f)
            if (m["alg"] != "ECDSA_P256_SHA256") throw GradleException("keys.json entry " + i + ": unsupported alg")
            KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(Base64.getDecoder().decode(m["spki"] as String)))
        }
    }
}

val copySigningKeys = tasks.register<CopySigningKeys>("copySigningKeys") { keys.set(signingKeys) }
val checkReleaseKeys = tasks.register<CheckReleaseKeys>("checkReleaseSigningKeys") { keys.set(signingKeys) }

androidComponents {
    onVariants { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(copySigningKeys, CopySigningKeys::out)
    }
}
tasks.matching { it.name == "preReleaseBuild" }.configureEach { dependsOn(checkReleaseKeys) }

// The only module allowed to import Firebase, network or crypto APIs (AGENTS.md §4.1). It
// implements the ports of :application.
dependencies {
    api(project(":application"))
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.ai)
    implementation(libs.firebase.ai.ondevice)
    implementation(libs.firebase.auth)
    implementation(libs.firebase.config)
    implementation(libs.firebase.firestore)
    implementation(libs.firebase.functions)
    implementation(libs.firebase.messaging)
    implementation(libs.firebase.appcheck.playintegrity)
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play)
    implementation(libs.googleid)
    implementation(libs.tink.android)
    implementation(libs.mlkit.text.recognition)
    implementation(libs.stream.webrtc)
    implementation(libs.health.connect)
    implementation("androidx.activity:activity:${libs.versions.activityCompose.get()}")
    implementation(libs.kotlinx.coroutines.core)
    implementation(libs.kotlinx.coroutines.play.services)
    testImplementation(libs.kotlin.test)
    testImplementation(libs.kotlinx.coroutines.test)
}
