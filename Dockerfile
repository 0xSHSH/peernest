FROM eclipse-temurin:21-jdk AS compiler
WORKDIR /build
COPY src src
RUN javac --release 17 -d classes src/main/java/p2p/App.java

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=compiler /build/classes classes
COPY ui/index.html ui/
COPY ui/dist ui/dist
COPY ui/Manrope-LICENSE.txt ui/
USER 10001
ENV HOST=0.0.0.0
EXPOSE 8787
ENTRYPOINT ["java", "-cp", "classes", "p2p.App"]
